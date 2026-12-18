/**
 * TÀI LIỆU CC VÀ CNCH — Pro Tactical Knowledge & AI Retrieval Engine (V6)
 * Đội 3 - Phòng PC07 - Công an tỉnh Đắk Lắk
 * Bản quyền: Quý Cao - Đội 3 - PC07 Đắk Lắk
 */

(function (window, document) {
  'use strict';

  // ==========================================================================
  // 1. CONFIGURATION
  // ==========================================================================
  const CONFIG = {
    STORAGE_KEYS: {
      BOOKMARKS: 'pccc_bookmarks_v4',
      RECENT: 'pccc_recent_v4',
      THEME: 'pccc_theme_v4',
      FONT_SIZE: 'pccc_fontsize_v4',
      LAST_VIEW: 'pccc_lastview_v4'
    },
    DEBOUNCE_DELAY: 110,
    DEFAULT_CAT_ID: 'cat_1',
    DEFAULT_ITEM_ID: 'tt36_ch1',
    DEFAULT_SUBITEM_ID: 'tt36_d1',
    FALLBACK_IMAGE: 'assets/images/pccc_placeholder.svg',
    SHORT_CAT_LABELS: {
      cat_1: 'Pháp quy',
      cat_2: 'Kỹ thuật CN',
      cat_3: 'Thể lực',
      cat_4: 'Đội hình CC',
      cat_5: 'Đội hình CNCH',
      cat_6: 'CT Chữa cháy',
      cat_7: 'CT CNCH',
      cat_8: 'Phương tiện'
    }
  };

  // ==========================================================================
  // 2. UTILITIES (VIETNAMESE NORMALIZATION, SAFE ESCAPING, HIGHLIGHTING)
  // ==========================================================================
  const Utils = {
    debounce(fn, delay = CONFIG.DEBOUNCE_DELAY) {
      let timer = null;
      return function (...args) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          fn.apply(this, args);
          timer = null;
        }, delay);
      };
    },

    escapeHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    },

    /**
     * True Vietnamese accent-insensitive normalizer (handles đ/Đ properly)
     */
    normVN(str) {
      if (!str) return '';
      return String(str)
        .toLowerCase()
        .replace(/đ/g, 'd')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    },

    stripHtml(html) {
      if (!html) return '';
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
    },

    /**
     * Highlights matched tokens in plain text safely (accent-insensitive)
     */
    highlightText(text, rawQuery) {
      const safe = this.escapeHtml(text || '');
      const tokens = this.normVN(rawQuery).split(' ').filter(t => t.length >= 2);
      if (!tokens.length || !safe) return safe;

      // Build accent-insensitive character position map on original text
      const orig = String(text || '');
      const normChars = [];
      const origIdxMap = [];
      for (let i = 0; i < orig.length; i++) {
        const ch = orig[i].toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        for (let k = 0; k < ch.length; k++) {
          normChars.push(ch[k]);
          origIdxMap.push(i);
        }
      }
      const normStr = normChars.join('');
      const isWordBoundary = (s, start, end) => {
        const before = start > 0 ? s[start - 1] : ' ';
        const after = end < s.length ? s[end] : ' ';
        return !/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after);
      };

      const ranges = [];
      tokens.forEach(tok => {
        let pos = 0;
        let guard = 0;
        while ((pos = normStr.indexOf(tok, pos)) !== -1 && guard < 12) {
          // For short 2-character tokens (like "bo", "xe", "cc"), require whole-word boundaries to avoid noisy partial hits
          if (tok.length <= 2 && !isWordBoundary(normStr, pos, pos + tok.length)) {
            pos += 1;
            continue;
          }
          const startOrig = origIdxMap[pos];
          const endOrig = origIdxMap[Math.min(pos + tok.length - 1, origIdxMap.length - 1)] + 1;
          ranges.push([startOrig, endOrig]);
          pos += tok.length;
          guard++;
        }
      });

      if (!ranges.length) return safe;
      ranges.sort((a, b) => a[0] - b[0]);
      // Merge overlapping ranges
      const merged = [ranges[0]];
      for (let i = 1; i < ranges.length; i++) {
        const prev = merged[merged.length - 1];
        if (ranges[i][0] <= prev[1]) {
          prev[1] = Math.max(prev[1], ranges[i][1]);
        } else {
          merged.push(ranges[i]);
        }
      }

      let out = '';
      let cursor = 0;
      merged.forEach(([s, e]) => {
        out += this.escapeHtml(orig.slice(cursor, s));
        out += '<mark class="search-hl">' + this.escapeHtml(orig.slice(s, e)) + '</mark>';
        cursor = e;
      });
      out += this.escapeHtml(orig.slice(cursor));
      return out;
    },

    /**
     * Find best matching snippet from paragraphs for a query
     */
    findBestSnippet(paragraphs, fallbackSummary, queryTokens) {
      if (paragraphs && paragraphs.length) {
        let bestP = null;
        let bestHits = 0;
        for (let i = 0; i < paragraphs.length; i++) {
          const p = paragraphs[i];
          if (!p || p.length < 15) continue;
          const pNorm = this.normVN(p);
          let hits = 0;
          for (let j = 0; j < queryTokens.length; j++) {
            if (pNorm.includes(queryTokens[j])) hits++;
          }
          if (hits > bestHits) {
            bestHits = hits;
            bestP = p;
            if (hits === queryTokens.length) break;
          }
        }
        if (bestP) {
          return bestP.length > 220 ? bestP.slice(0, 220) + '...' : bestP;
        }
      }
      const s = fallbackSummary || (paragraphs && paragraphs[0]) || '';
      return s.length > 220 ? s.slice(0, 220) + '...' : s;
    }
  };

  // ==========================================================================
  // 3. DATA STORE & FULL-TEXT ACCENT-INSENSITIVE INDEX
  // ==========================================================================
  const Store = {
    database: window.PCCC_DATABASE || [],
    catMap: new Map(),
    itemMap: new Map(),
    subItemMap: new Map(),
    searchIndex: [],
    flatNav: [],
    totalPhotos: 0,

    state: {
      currentView: 'detail', // 'dashboard' | 'detail'
      currentCatId: null,
      currentItemId: null,
      currentSubItemId: null,
      activeFilter: 'all',
      bookmarks: new Set(),
      recent: []
    },

    init() {
      // Load persisted bookmarks & recent items
      try {
        const rawBmk = localStorage.getItem(CONFIG.STORAGE_KEYS.BOOKMARKS);
        if (rawBmk) this.state.bookmarks = new Set(JSON.parse(rawBmk));
      } catch (e) { this.state.bookmarks = new Set(); }

      try {
        const rawRec = localStorage.getItem(CONFIG.STORAGE_KEYS.RECENT);
        if (rawRec) this.state.recent = JSON.parse(rawRec) || [];
      } catch (e) { this.state.recent = []; }

      const uniqueImgs = new Set();

      this.database.forEach((cat) => {
        this.catMap.set(cat.id, cat);

        (cat.items || []).forEach((item) => {
          const itemWithCat = { ...item, catId: cat.id };
          this.itemMap.set(item.id, itemWithCat);
          (item.images || []).forEach(im => uniqueImgs.add(im));

          const hasSubs = item.subItems && item.subItems.length > 0;
          if (!hasSubs) {
            this.flatNav.push({ catId: cat.id, itemId: item.id, subId: null, title: item.title });
          }

          // Full normalized search body (100% of paragraphs + steps!)
          const bodyText = [
            ...(item.paragraphs || []),
            ...(item.steps || []).map(s => (s.stepTitle || '') + ' ' + Utils.stripHtml(s.stepContent || ''))
          ].join(' ');

          this.searchIndex.push({
            catId: cat.id,
            itemId: item.id,
            subId: null,
            catTitle: cat.title,
            title: item.title,
            groupName: item.groupName || '',
            summary: item.summary || '',
            sourceDoc: item.sourceDoc || '',
            sourceFile: item.sourceFile || '',
            pageRange: item.pageRange || '',
            citation: item.citation || '',
            paragraphs: item.paragraphs || [],
            steps: item.steps || [],
            titleNorm: Utils.normVN(item.title),
            summaryNorm: Utils.normVN(item.summary || ''),
            metaNorm: Utils.normVN([cat.title, item.groupName, item.sourceDoc, item.sourceFile].join(' ')),
            bodyNorm: Utils.normVN(bodyText)
          });

          (item.subItems || []).forEach((sub) => {
            this.subItemMap.set(sub.id, { ...sub, itemId: item.id, catId: cat.id });
            (sub.images || []).forEach(im => uniqueImgs.add(im));
            this.flatNav.push({ catId: cat.id, itemId: item.id, subId: sub.id, title: sub.title });

            const subBodyText = [
              ...(sub.paragraphs || []),
              ...(sub.steps || []).map(s => (s.stepTitle || '') + ' ' + Utils.stripHtml(s.stepContent || ''))
            ].join(' ');

            const displayTitle = `${sub.title}`;
            this.searchIndex.push({
              catId: cat.id,
              itemId: item.id,
              subId: sub.id,
              catTitle: cat.title,
              parentTitle: item.title,
              title: displayTitle,
              groupName: item.groupName || '',
              summary: sub.summary || item.summary || '',
              sourceDoc: sub.sourceDoc || item.sourceDoc || '',
              sourceFile: sub.sourceFile || item.sourceFile || '',
              pageRange: sub.pageRange || item.pageRange || '',
              citation: sub.citation || item.citation || '',
              paragraphs: sub.paragraphs || [],
              steps: sub.steps || [],
              titleNorm: Utils.normVN(item.title + ' ' + sub.title),
              summaryNorm: Utils.normVN(sub.summary || ''),
              metaNorm: Utils.normVN([cat.title, item.groupName, item.title, sub.sourceDoc || item.sourceDoc, sub.sourceFile || item.sourceFile].join(' ')),
              bodyNorm: Utils.normVN(subBodyText)
            });
          });
        });
      });

      this.totalPhotos = uniqueImgs.size;
    },

    getCategory(catId) { return this.catMap.get(catId); },
    getItem(itemId) { return this.itemMap.get(itemId); },
    getSubItem(subId) { return this.subItemMap.get(subId); },

    getPrevNext(catId, itemId, subId) {
      const idx = this.flatNav.findIndex(n => n.catId === catId && n.itemId === itemId && n.subId === (subId || null));
      if (idx === -1) return { prev: null, next: null };
      return {
        prev: idx > 0 ? this.flatNav[idx - 1] : null,
        next: idx + 1 < this.flatNav.length ? this.flatNav[idx + 1] : null
      };
    },

    recordRecent(catId, itemId, subId, title, catTitle, pageRange) {
      const key = `${catId}|${itemId}|${subId || ''}`;
      this.state.recent = this.state.recent.filter(r => r.key !== key);
      this.state.recent.unshift({ key, catId, itemId, subId: subId || null, title, catTitle, pageRange });
      if (this.state.recent.length > 8) this.state.recent.length = 8;
      try {
        localStorage.setItem(CONFIG.STORAGE_KEYS.RECENT, JSON.stringify(this.state.recent));
        localStorage.setItem(CONFIG.STORAGE_KEYS.LAST_VIEW, JSON.stringify({ catId, itemId, subId: subId || null }));
      } catch (e) {}
    },

    toggleBookmark(itemId) {
      if (this.state.bookmarks.has(itemId)) {
        this.state.bookmarks.delete(itemId);
      } else {
        this.state.bookmarks.add(itemId);
      }
      try {
        localStorage.setItem(CONFIG.STORAGE_KEYS.BOOKMARKS, JSON.stringify(Array.from(this.state.bookmarks)));
      } catch (e) {}
    },

    isBookmarked(itemId) {
      return this.state.bookmarks.has(itemId);
    },

    /**
     * Unified high-precision scoring engine used by BOTH Live Search & AI Copilot
     */
    queryIndex(rawQuery, maxResults = 10) {
      const qNorm = Utils.normVN(rawQuery);
      if (!qNorm) return [];
      const tokens = qNorm.split(' ').filter(t => t.length >= 2);
      const effectiveTokens = tokens.length ? tokens : [qNorm];

      const scored = [];
      this.searchIndex.forEach((entry) => {
        let score = 0;

        // Exact phrase boosts
        if (entry.titleNorm.includes(qNorm)) score += 30;
        else if (entry.summaryNorm.includes(qNorm)) score += 16;
        else if (entry.bodyNorm.includes(qNorm)) score += 14;

        // Per-token matching
        let matchedToks = 0;
        for (let i = 0; i < effectiveTokens.length; i++) {
          const tok = effectiveTokens[i];
          let tokScore = 0;
          if (entry.titleNorm.includes(tok)) tokScore += 9;
          if (entry.summaryNorm.includes(tok)) tokScore += 4.5;
          if (entry.metaNorm.includes(tok)) tokScore += 3;
          if (entry.bodyNorm.includes(tok)) tokScore += 2.5;
          if (tokScore > 0) {
            matchedToks++;
            score += tokScore;
          }
        }

        // All-tokens coverage bonus
        if (effectiveTokens.length > 1 && matchedToks === effectiveTokens.length) {
          score += 12;
        }

        // Domain intent boosts (safe, uses itemId/subId instead of undefined entry.id!)
        const idStr = ((entry.itemId || '') + ' ' + (entry.subId || '')).toLowerCase();
        if ((qNorm.includes('tt36') || qNorm.includes('thong tu 36') || qNorm.includes(' 36')) && idStr.includes('tt36')) score += 14;
        if ((qNorm.includes('tt37') || qNorm.includes('thong tu 37') || qNorm.includes(' 37')) && idStr.includes('tt37')) score += 14;
        if (qNorm.includes('1974') && idStr.includes('cv1974')) score += 16;
        if ((qNorm.includes('11 dong tac') || qNorm.includes('the luc 11')) && idStr.includes('tl_16')) score += 20;

        // Prefer leaf articles (subItems) slightly over parent folder wrappers when both match equally
        if (entry.subId) score += 1.5;

        if (score > 0) {
          scored.push({ entry, score, matchedToks });
        }
      });

      scored.sort((a, b) => b.score - a.score);

      const seen = new Set();
      const results = [];
      for (let i = 0; i < scored.length; i++) {
        const e = scored[i].entry;
        const uniq = `${e.catId}|${e.itemId}|${e.subId || ''}`;
        if (!seen.has(uniq)) {
          seen.add(uniq);
          results.push(e);
          if (results.length >= maxResults) break;
        }
      }
      return results;
    }
  };

  // ==========================================================================
  // 4. MODAL SERVICE (GALLERY LIGHTBOX WITH PREV/NEXT + STEP PLAYER)
  // ==========================================================================
  const ModalService = {
    DOM: {},
    gallery: [],
    galleryIdx: 0,
    playerSteps: [],
    playerIndex: 0,
    zoomState: { zoom: 1, rotation: 0, panX: 0, panY: 0, isDragging: false, startX: 0, startY: 0 },

    init() {
      this.DOM = {
        lightboxModal: document.getElementById('lightboxModal'),
        lightboxViewport: document.getElementById('lightboxViewport'),
        lightboxImg: document.getElementById('lightboxImg'),
        lightboxCaption: document.getElementById('lightboxCaption'),
        lightboxCounter: document.getElementById('lightboxCounter'),
        lightboxClose: document.getElementById('lightboxClose'),
        lightboxPrev: document.getElementById('lightboxPrev'),
        lightboxNext: document.getElementById('lightboxNext'),
        lightboxZoomLevel: document.getElementById('lightboxZoomLevel'),
        btnZoomIn: document.getElementById('btnZoomIn'),
        btnZoomOut: document.getElementById('btnZoomOut'),
        btnZoomReset: document.getElementById('btnZoomReset'),
        btnRotate: document.getElementById('btnRotate'),
        btnDownloadImg: document.getElementById('btnDownloadImg'),

        playerModal: document.getElementById('playerModal'),
        playerClose: document.getElementById('playerClose'),
        playerTitle: document.getElementById('playerTitle'),
        playerStepNum: document.getElementById('playerStepNum'),
        playerProgressFill: document.getElementById('playerProgressFill'),
        playerStepTitle: document.getElementById('playerStepTitle'),
        playerStepDesc: document.getElementById('playerStepDesc'),
        playerStepImg: document.getElementById('playerStepImg'),
        playerPrevBtn: document.getElementById('playerPrevBtn'),
        playerNextBtn: document.getElementById('playerNextBtn')
      };
      this.bindEvents();
    },

    bindEvents() {
      const D = this.DOM;
      if (D.lightboxClose) D.lightboxClose.addEventListener('click', () => this.closeLightbox());
      if (D.lightboxModal) {
        D.lightboxModal.addEventListener('click', (e) => {
          if (e.target === D.lightboxModal) this.closeLightbox();
        });
      }
      if (D.lightboxPrev) D.lightboxPrev.addEventListener('click', (e) => { e.stopPropagation(); this.stepGallery(-1); });
      if (D.lightboxNext) D.lightboxNext.addEventListener('click', (e) => { e.stopPropagation(); this.stepGallery(1); });

      if (D.btnZoomIn) D.btnZoomIn.addEventListener('click', (e) => { e.stopPropagation(); this.setZoom(this.zoomState.zoom + 0.25); });
      if (D.btnZoomOut) D.btnZoomOut.addEventListener('click', (e) => { e.stopPropagation(); this.setZoom(this.zoomState.zoom - 0.25); });
      if (D.btnZoomReset) D.btnZoomReset.addEventListener('click', (e) => { e.stopPropagation(); this.resetZoom(); });
      if (D.btnRotate) D.btnRotate.addEventListener('click', (e) => {
        e.stopPropagation();
        this.zoomState.rotation = (this.zoomState.rotation + 90) % 360;
        this.applyTransform();
      });
      if (D.btnDownloadImg) D.btnDownloadImg.addEventListener('click', (e) => {
        e.stopPropagation();
        if (D.lightboxImg && D.lightboxImg.src) {
          const a = document.createElement('a');
          a.href = D.lightboxImg.src;
          a.download = `PCCC_HinhAnh_${Date.now()}.webp`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        }
      });

      if (D.lightboxViewport) {
        D.lightboxViewport.addEventListener('wheel', (e) => {
          e.preventDefault();
          this.setZoom(this.zoomState.zoom + (e.deltaY < 0 ? 0.22 : -0.22));
        }, { passive: false });

        D.lightboxViewport.addEventListener('mousedown', (e) => {
          if (e.button !== 0 || e.target.closest('.lightbox-nav-btn')) return;
          this.zoomState.isDragging = true;
          this.zoomState.startX = e.clientX - this.zoomState.panX;
          this.zoomState.startY = e.clientY - this.zoomState.panY;
          D.lightboxViewport.classList.add('is-dragging');
        });

        window.addEventListener('mousemove', (e) => {
          if (!this.zoomState.isDragging) return;
          this.zoomState.panX = e.clientX - this.zoomState.startX;
          this.zoomState.panY = e.clientY - this.zoomState.startY;
          this.applyTransform();
        });

        window.addEventListener('mouseup', () => {
          if (this.zoomState.isDragging) {
            this.zoomState.isDragging = false;
            D.lightboxViewport.classList.remove('is-dragging');
          }
        });

        D.lightboxViewport.addEventListener('dblclick', (e) => {
          if (e.target.closest('.lightbox-nav-btn')) return;
          e.preventDefault();
          if (this.zoomState.zoom > 1.1) this.resetZoom();
          else this.setZoom(2.0);
        });

        // Mobile Touch Swipe Left/Right & Double-Tap in Lightbox
        let touchStartX = 0;
        let touchStartY = 0;
        let lastTapTime = 0;
        D.lightboxViewport.addEventListener('touchstart', (e) => {
          if (e.touches.length === 1) {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
          }
        }, { passive: true });

        D.lightboxViewport.addEventListener('touchend', (e) => {
          if (e.changedTouches.length !== 1) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          const dy = e.changedTouches[0].clientY - touchStartY;
          if (this.zoomState.zoom <= 1.05 && Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
            this.stepGallery(dx < 0 ? 1 : -1);
            return;
          }
          const now = Date.now();
          if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && (now - lastTapTime) < 300) {
            if (this.zoomState.zoom > 1.1) this.resetZoom();
            else this.setZoom(2.0);
          }
          lastTapTime = now;
        }, { passive: true });
      }

      if (D.playerClose) D.playerClose.addEventListener('click', () => this.closePlayer());
      if (D.playerModal) {
        D.playerModal.addEventListener('click', (e) => {
          if (e.target === D.playerModal) this.closePlayer();
        });
      }
      if (D.playerPrevBtn) D.playerPrevBtn.addEventListener('click', () => this.changePlayerStep(-1));
      if (D.playerNextBtn) D.playerNextBtn.addEventListener('click', () => this.changePlayerStep(1));

      window.addEventListener('keydown', (e) => {
        if (D.lightboxModal && D.lightboxModal.classList.contains('active')) {
          if (e.key === 'Escape') this.closeLightbox();
          else if (e.key === 'ArrowLeft') this.stepGallery(-1);
          else if (e.key === 'ArrowRight') this.stepGallery(1);
          else if (e.key === '+' || e.key === '=') this.setZoom(this.zoomState.zoom + 0.25);
          else if (e.key === '-' || e.key === '_') this.setZoom(this.zoomState.zoom - 0.25);
          else if (e.key === '0') this.resetZoom();
          else if (e.key === 'r' || e.key === 'R') {
            this.zoomState.rotation = (this.zoomState.rotation + 90) % 360;
            this.applyTransform();
          }
          return;
        }
        if (D.playerModal && D.playerModal.classList.contains('active')) {
          if (e.key === 'Escape') this.closePlayer();
          else if (e.key === 'ArrowLeft') this.changePlayerStep(-1);
          else if (e.key === 'ArrowRight') this.changePlayerStep(1);
        }
      });
    },

    setZoom(val) {
      this.zoomState.zoom = Math.round(Math.max(0.5, Math.min(5.0, val)) * 100) / 100;
      if (this.zoomState.zoom <= 1.0) {
        this.zoomState.panX = 0;
        this.zoomState.panY = 0;
      }
      this.applyTransform();
    },

    resetZoom() {
      this.zoomState.zoom = 1.0;
      this.zoomState.panX = 0;
      this.zoomState.panY = 0;
      this.zoomState.rotation = 0;
      this.applyTransform();
    },

    applyTransform() {
      const D = this.DOM;
      if (!D.lightboxImg) return;
      const { zoom, panX, panY, rotation } = this.zoomState;
      D.lightboxImg.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom}) rotate(${rotation}deg)`;
      if (D.lightboxZoomLevel) D.lightboxZoomLevel.textContent = `${Math.round(zoom * 100)}%`;
      if (D.lightboxViewport) D.lightboxViewport.classList.toggle('is-zoomed', zoom > 1.05);
    },

    openLightbox(src, caption, galleryList = null, startIndex = 0) {
      const D = this.DOM;
      if (!D.lightboxModal || !D.lightboxImg) return;
      this.gallery = (galleryList && galleryList.length) ? galleryList : [{ src, caption }];
      this.galleryIdx = Math.max(0, Math.min(startIndex, this.gallery.length - 1));
      this.renderLightboxSlide();
      D.lightboxModal.classList.add('active');
    },

    renderLightboxSlide() {
      const D = this.DOM;
      const item = this.gallery[this.galleryIdx];
      if (!item) return;
      D.lightboxImg.src = item.src;
      if (D.lightboxCaption) D.lightboxCaption.textContent = item.caption || 'Hình ảnh nghiệp vụ PCCC & CNCH';
      if (D.lightboxCounter) D.lightboxCounter.textContent = `${this.galleryIdx + 1} / ${this.gallery.length}`;
      const multi = this.gallery.length > 1;
      if (D.lightboxPrev) D.lightboxPrev.style.display = multi ? 'flex' : 'none';
      if (D.lightboxNext) D.lightboxNext.style.display = multi ? 'flex' : 'none';
      this.resetZoom();
    },

    stepGallery(delta) {
      if (this.gallery.length <= 1) return;
      this.galleryIdx = (this.galleryIdx + delta + this.gallery.length) % this.gallery.length;
      this.renderLightboxSlide();
    },

    closeLightbox() {
      if (this.DOM.lightboxModal) this.DOM.lightboxModal.classList.remove('active');
      this.resetZoom();
    },

    openPlayer(steps, title) {
      if (!steps || !steps.length) return;
      this.playerSteps = steps;
      this.playerIndex = 0;
      if (this.DOM.playerTitle) this.DOM.playerTitle.textContent = title;
      this.updatePlayerContent();
      if (this.DOM.playerModal) this.DOM.playerModal.classList.add('active');
    },

    updatePlayerContent() {
      const D = this.DOM;
      const cur = this.playerSteps[this.playerIndex];
      if (!cur) return;
      if (D.playerStepNum) D.playerStepNum.textContent = `Bước ${this.playerIndex + 1} / ${this.playerSteps.length}`;
      if (D.playerProgressFill) D.playerProgressFill.style.width = `${((this.playerIndex + 1) / this.playerSteps.length) * 100}%`;
      if (D.playerStepTitle) D.playerStepTitle.textContent = cur.stepTitle || `Bước ${this.playerIndex + 1}`;
      if (D.playerStepDesc) D.playerStepDesc.innerHTML = cur.stepContent || '';
      if (D.playerStepImg) {
        if (cur.images && cur.images.length) {
          D.playerStepImg.src = cur.images[0];
          D.playerStepImg.style.display = 'block';
        } else {
          D.playerStepImg.style.display = 'none';
        }
      }
      if (D.playerPrevBtn) D.playerPrevBtn.disabled = (this.playerIndex === 0);
      if (D.playerNextBtn) {
        D.playerNextBtn.innerHTML = (this.playerIndex === this.playerSteps.length - 1)
          ? 'Hoàn thành <i class="fa-solid fa-check"></i>'
          : 'Bước tiếp theo <i class="fa-solid fa-arrow-right"></i>';
      }
    },

    changePlayerStep(delta) {
      const next = this.playerIndex + delta;
      if (next < 0) return;
      if (next >= this.playerSteps.length) { this.closePlayer(); return; }
      this.playerIndex = next;
      this.updatePlayerContent();
    },

    closePlayer() {
      if (this.DOM.playerModal) this.DOM.playerModal.classList.remove('active');
    }
  };

  // ==========================================================================
  // 5. TREE NAVIGATION CONTROLLER (STAYS 100% INTACT DURING TOP SEARCH!)
  // ==========================================================================
  const TreeController = {
    container: null,
    chipsContainer: null,

    init() {
      this.container = document.getElementById('treeContainer');
      this.chipsContainer = document.getElementById('sidebarFilterChips');
      this.renderFilterChips();
      this.bindDelegatedEvents();
      this.render();
    },

    renderFilterChips() {
      if (!this.chipsContainer) return;
      const bmkCount = Store.state.bookmarks.size;
      const chips = [
        `<button class="chip-btn ${Store.state.activeFilter === 'all' ? 'active' : ''}" data-filter="all">Tất cả (${Store.database.length})</button>`
      ];
      Store.database.forEach((cat) => {
        const label = CONFIG.SHORT_CAT_LABELS[cat.id] || cat.title.split('.')[0];
        const count = cat.id === 'cat_8'
          ? cat.items.reduce((acc, it) => acc + (it.subItems ? it.subItems.length : 0), 0)
          : cat.items.length;
        chips.push(`<button class="chip-btn ${Store.state.activeFilter === cat.id ? 'active' : ''}" data-filter="${cat.id}">${label} (${count})</button>`);
      });
      chips.push(`<button class="chip-btn ${Store.state.activeFilter === 'bookmarks' ? 'active' : ''}" data-filter="bookmarks"><i class="fa-solid fa-star" style="color: #fbbf24;"></i> Đã lưu (${bmkCount})</button>`);
      this.chipsContainer.innerHTML = chips.join('');
    },

    bindDelegatedEvents() {
      if (this.chipsContainer) {
        this.chipsContainer.addEventListener('click', (e) => {
          const btn = e.target.closest('.chip-btn');
          if (!btn) return;
          Store.state.activeFilter = btn.dataset.filter;
          this.chipsContainer.querySelectorAll('.chip-btn').forEach(b => b.classList.toggle('active', b === btn));
          this.render();
        });
      }

      const btnExpandAll = document.getElementById('btnExpandAll');
      const btnCollapseAll = document.getElementById('btnCollapseAll');
      if (btnExpandAll) {
        btnExpandAll.addEventListener('click', () => {
          this.container.querySelectorAll('.tree-category, .tree-group-container').forEach(el => el.classList.add('open'));
        });
      }
      if (btnCollapseAll) {
        btnCollapseAll.addEventListener('click', () => {
          this.container.querySelectorAll('.tree-category, .tree-group-container').forEach(el => el.classList.remove('open'));
          this.container.querySelectorAll('.nested-tree-list').forEach(el => { el.style.display = 'none'; });
          this.container.querySelectorAll('.tree-item-btn.has-nested').forEach(el => el.classList.remove('open'));
        });
      }

      if (!this.container) return;
      this.container.addEventListener('click', (e) => {
        const catHeader = e.target.closest('.tree-cat-header');
        if (catHeader) {
          const catEl = document.getElementById(`tree_cat_${catHeader.dataset.catId}`);
          if (catEl) catEl.classList.toggle('open');
          return;
        }

        const grpBtn = e.target.closest('.tree-group-header-btn');
        if (grpBtn) {
          const grpContainer = grpBtn.closest('.tree-group-container');
          if (grpContainer) grpContainer.classList.toggle('open');
          return;
        }

        const itemBtn = e.target.closest('.tree-item-btn');
        if (itemBtn) {
          const { catId, itemId } = itemBtn.dataset;
          if (itemBtn.classList.contains('has-nested')) {
            const nestedList = itemBtn.parentElement.querySelector('.nested-tree-list');
            if (nestedList) {
              const isOpen = nestedList.style.display === 'block';
              nestedList.style.display = isOpen ? 'none' : 'block';
              itemBtn.classList.toggle('open', !isOpen);
              const icon = itemBtn.querySelector('.item-icon');
              if (icon && !icon.classList.contains('fa-star')) {
                icon.className = (!isOpen ? 'fa-solid fa-folder-open' : 'fa-solid fa-folder') + ' item-icon';
              }
            }
          }
          App.selectItem(catId, itemId);
          return;
        }

        const subBtn = e.target.closest('.nested-item-btn');
        if (subBtn) {
          App.selectItem(subBtn.dataset.catId, subBtn.dataset.itemId, subBtn.dataset.subId);
        }
      });
    },

    render() {
      if (!this.container) return;
      const activeFilter = Store.state.activeFilter;
      const html = [];

      Store.database.forEach((cat) => {
        if (activeFilter !== 'all') {
          if (activeFilter === 'bookmarks') {
            if (!cat.items.some(it => Store.isBookmarked(it.id))) return;
          } else if (activeFilter !== cat.id) {
            return;
          }
        }

        const itemsToShow = activeFilter === 'bookmarks'
          ? cat.items.filter(it => Store.isBookmarked(it.id))
          : cat.items;

        const isCatOpen = cat.id === Store.state.currentCatId || activeFilter !== 'all';
        const isCatActive = cat.id === Store.state.currentCatId;

        html.push(`
          <div class="tree-category ${isCatOpen ? 'open' : ''} ${isCatActive ? 'active-cat' : ''}" id="tree_cat_${cat.id}">
            <div class="tree-cat-header" data-cat-id="${cat.id}" title="${Utils.escapeHtml(cat.title)}">
              <div class="cat-title-group">
                <div class="cat-icon"><i class="${cat.icon || 'fa-solid fa-folder'}"></i></div>
                <span>${Utils.escapeHtml(cat.title)}</span>
              </div>
              <div class="cat-right-meta">
                <span class="cat-badge-count">${itemsToShow.length}</span>
                <i class="fa-solid fa-chevron-right cat-arrow"></i>
              </div>
            </div>
            <div class="tree-items-list" id="items_list_${cat.id}">
        `);

        const groups = new Map();
        itemsToShow.forEach((item) => {
          const grp = item.groupName || '';
          if (!groups.has(grp)) groups.set(grp, []);
          groups.get(grp).push(item);
        });

        groups.forEach((groupItems, grpName) => {
          const isGroupPresent = grpName.trim().length > 0;
          const isGroupOpen = groupItems.some(it => it.id === Store.state.currentItemId) || activeFilter !== 'all' || (cat.id === Store.state.currentCatId && groups.size <= 3);

          if (isGroupPresent) {
            html.push(`
              <div class="tree-group-container ${isGroupOpen ? 'open' : ''}">
                <button class="tree-group-header-btn" title="${Utils.escapeHtml(grpName)}">
                  <span style="display:flex;align-items:center;gap:4px;overflow:hidden;min-width:0;">
                    <i class="fa-solid fa-chevron-right group-arrow"></i>
                    <i class="fa-solid fa-folder" style="color:var(--accent-amber);flex-shrink:0;"></i>
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${Utils.escapeHtml(grpName)}</span>
                  </span>
                  <span class="cat-badge-count">${groupItems.length}</span>
                </button>
                <div class="tree-group-content">
            `);
          }

          groupItems.forEach((item) => {
            const isItemActive = item.id === Store.state.currentItemId && !Store.state.currentSubItemId;
            const hasSubItems = item.subItems && item.subItems.length > 0;
            const isBookmarked = Store.isBookmarked(item.id);
            const isSubOpen = item.id === Store.state.currentItemId;

            html.push(`
              <div class="tree-item-wrapper">
                <button class="tree-item-btn ${isItemActive ? 'active' : ''} ${hasSubItems ? 'has-nested' : ''} ${isSubOpen ? 'open' : ''}" data-cat-id="${cat.id}" data-item-id="${item.id}" title="${Utils.escapeHtml(item.title)}">
                  <span style="display:flex;align-items:center;gap:4px;overflow:hidden;flex:1;min-width:0;">
                    ${hasSubItems ? '<i class="fa-solid fa-chevron-right item-twisty"></i>' : '<span style="width:11px;display:inline-block;flex-shrink:0;"></span>'}
                    <i class="${isBookmarked ? 'fa-solid fa-star' : (hasSubItems ? (isSubOpen ? 'fa-solid fa-folder-open' : 'fa-solid fa-folder') : 'fa-regular fa-file-lines')} item-icon" style="${isBookmarked ? 'color:#fbbf24;' : ''}"></i>
                    <span class="item-title-text">${Utils.escapeHtml(item.title)}</span>
                  </span>
                  ${hasSubItems ? `<span class="item-subcount">${item.subItems.length}</span>` : ''}
                </button>
            `);

            if (hasSubItems) {
              html.push(`<div class="nested-tree-list" style="display:${isSubOpen ? 'block' : 'none'};">`);
              item.subItems.forEach((sub) => {
                const isSubActive = sub.id === Store.state.currentSubItemId;
                const iconClass = cat.id === 'cat_1' ? 'fa-solid fa-scale-balanced' : 'fa-regular fa-file-lines';
                html.push(`
                  <button class="nested-item-btn ${isSubActive ? 'active' : ''}" data-cat-id="${cat.id}" data-item-id="${item.id}" data-sub-id="${sub.id}" title="${Utils.escapeHtml(sub.title)}">
                    <i class="${iconClass} article-icon"></i>
                    <span class="article-title-text">${Utils.escapeHtml(sub.title)}</span>
                  </button>
                `);
              });
              html.push('</div>');
            }
            html.push('</div>');
          });

          if (isGroupPresent) html.push('</div></div>');
        });

        html.push('</div></div>');
      });

      if (!html.length) {
        html.push(`<div style="padding:28px 16px;text-align:center;color:var(--text-muted);font-size:13px;"><i class="fa-regular fa-star" style="font-size:24px;margin-bottom:8px;display:block;color:var(--cand-gold);"></i>Chưa có bài học nào được đánh dấu.<br>Nhấn nút <strong>Đánh dấu</strong> khi đọc bài để lưu nhanh.</div>`);
      }

      this.container.innerHTML = html.join('');
    },

    updateBookmarkIcon(itemId) {
      this.renderFilterChips();
      if (Store.state.activeFilter === 'bookmarks') {
        this.render();
        return;
      }
      const btn = this.container.querySelector(`.tree-item-btn[data-item-id="${itemId}"]`);
      if (!btn) return;
      const icon = btn.querySelector('.item-icon');
      if (!icon) return;
      const isBmk = Store.isBookmarked(itemId);
      const hasNested = btn.classList.contains('has-nested');
      const isOpen = btn.classList.contains('open');
      icon.className = (isBmk ? 'fa-solid fa-star' : (hasNested ? (isOpen ? 'fa-solid fa-folder-open' : 'fa-solid fa-folder') : 'fa-regular fa-file-lines')) + ' item-icon';
      icon.style.color = isBmk ? '#fbbf24' : '';
    },

    updateActiveClasses() {
      if (!this.container) return;
      this.container.querySelectorAll('.tree-item-btn.active, .nested-item-btn.active').forEach(el => el.classList.remove('active'));
      this.container.querySelectorAll('.tree-category.active-cat').forEach(el => el.classList.remove('active-cat'));

      let activeEl = null;
      if (Store.state.currentSubItemId) {
        activeEl = this.container.querySelector(`.nested-item-btn[data-sub-id="${Store.state.currentSubItemId}"]`);
        if (activeEl) {
          activeEl.classList.add('active');
          const nestedList = activeEl.closest('.nested-tree-list');
          if (nestedList) {
            nestedList.style.display = 'block';
            const parentBtn = nestedList.parentElement.querySelector('.tree-item-btn');
            if (parentBtn) {
              parentBtn.classList.add('open');
              const ic = parentBtn.querySelector('.item-icon');
              if (ic && !ic.classList.contains('fa-star')) ic.className = 'fa-solid fa-folder-open item-icon';
            }
          }
        }
      } else if (Store.state.currentItemId) {
        activeEl = this.container.querySelector(`.tree-item-btn[data-item-id="${Store.state.currentItemId}"]`);
        if (activeEl) activeEl.classList.add('active');
      }

      if (activeEl) {
        const grpEl = activeEl.closest('.tree-group-container');
        if (grpEl) grpEl.classList.add('open');
        const catEl = activeEl.closest('.tree-category');
        if (catEl) {
          catEl.classList.add('open');
          catEl.classList.add('active-cat');
        }
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  };

  // ==========================================================================
  // 6. CONTENT PANEL (DASHBOARD + FULL DETAIL READER + ON-PAGE TOC)
  // ==========================================================================
  const ContentController = {
    panel: null,
    inner: null,
    progressBar: null,
    backToTopBtn: null,

    init() {
      this.panel = document.getElementById('contentPanel');
      this.inner = document.getElementById('contentInner');
      this.progressBar = document.getElementById('readingProgressBar');
      this.backToTopBtn = document.getElementById('btnBackToTop');
      this.bindDelegatedEvents();
      this.bindScrollEffects();
    },

    bindScrollEffects() {
      if (!this.panel) return;
      this.panel.addEventListener('scroll', () => {
        const scrollTop = this.panel.scrollTop;
        const maxScroll = this.panel.scrollHeight - this.panel.clientHeight;
        const pct = maxScroll > 0 ? Math.min(100, (scrollTop / maxScroll) * 100) : 0;
        if (this.progressBar) this.progressBar.style.width = `${pct}%`;
        if (this.backToTopBtn) this.backToTopBtn.classList.toggle('visible', scrollTop > 380);
      }, { passive: true });

      if (this.backToTopBtn) {
        this.backToTopBtn.addEventListener('click', () => {
          this.panel.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }
    },

    bindDelegatedEvents() {
      if (!this.panel) return;
      this.panel.addEventListener('click', (e) => {
        // Dashboard category card click
        const dashCat = e.target.closest('.dashboard-cat-card');
        if (dashCat) {
          const cat = Store.getCategory(dashCat.dataset.catId);
          if (cat && cat.items && cat.items.length) {
            const firstItem = cat.items[0];
            const firstSub = (firstItem.subItems && firstItem.subItems.length) ? firstItem.subItems[0].id : null;
            App.selectItem(cat.id, firstItem.id, firstSub);
          }
          return;
        }

        // Quick link (Recent / Bookmarks / Breadcrumb / Prev-Next)
        const navTarget = e.target.closest('[data-nav-cat]');
        if (navTarget) {
          App.selectItem(navTarget.dataset.navCat, navTarget.dataset.navItem, navTarget.dataset.navSub || null);
          return;
        }

        const homeCrumb = e.target.closest('[data-go-home]');
        if (homeCrumb) {
          App.showDashboard();
          return;
        }

        const dashAiBtn = e.target.closest('#btnDashOpenAi');
        if (dashAiBtn) {
          AiAssistantService.openModal();
          return;
        }

        const dashTreeBtn = e.target.closest('#btnDashOpenTree');
        if (dashTreeBtn) {
          if (window.innerWidth <= 1024) {
            document.body.classList.remove('sidebar-collapsed');
            document.body.classList.add('mobile-sidebar-open');
            const mobTreeBtn = document.getElementById('mobTabTree');
            if (mobTreeBtn) mobTreeBtn.classList.add('active');
          } else {
            document.body.classList.remove('sidebar-collapsed');
            const grid = document.querySelector('.dashboard-grid');
            if (grid) grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
          return;
        }

        const statAction = e.target.closest('[data-stat-action]');
        if (statAction) {
          const act = statAction.dataset.statAction;
          if (act === 'cats') {
            if (window.innerWidth <= 1024) {
              document.body.classList.add('mobile-sidebar-open');
              const mobTreeBtn = document.getElementById('mobTabTree');
              if (mobTreeBtn) mobTreeBtn.classList.add('active');
            } else {
              const grid = document.querySelector('.dashboard-grid');
              if (grid) grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          } else if (act === 'search') {
            const si = document.getElementById('searchInput');
            if (si) { si.focus(); si.select(); }
          } else if (act === 'bookmarks') {
            const bm = document.getElementById('dashBookmarksSection');
            if (bm) bm.scrollIntoView({ behavior: 'smooth', block: 'start' });
            else App.showToast('Chưa có mục đánh dấu — nhấn nút ★ trong bài học để lưu nhanh!');
          }
          return;
        }

        // On-Page TOC jump
        const tocPill = e.target.closest('.toc-pill');
        if (tocPill) {
          const el = document.getElementById(tocPill.dataset.targetId);
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }

        // Copy / Download / Print / Bookmark / Player
        const copyBtn = e.target.closest('.btn-copy-text');
        if (copyBtn) { this.handleCopyText(copyBtn); return; }

        if (e.target.closest('.btn-download-doc')) { this.handleDownloadDoc(); return; }
        if (e.target.closest('.btn-print')) { window.print(); return; }

        const bmkBtn = e.target.closest('.btn-bookmark');
        if (bmkBtn) {
          const itemId = bmkBtn.dataset.itemId;
          Store.toggleBookmark(itemId);
          TreeController.updateBookmarkIcon(itemId);
          const isNow = Store.isBookmarked(itemId);
          bmkBtn.innerHTML = `<i class="${isNow ? 'fa-solid fa-star' : 'fa-regular fa-star'}" style="${isNow ? 'color:#fbbf24;' : ''}"></i><span>${isNow ? 'Đã lưu' : 'Đánh dấu'}</span>`;
          return;
        }

        if (e.target.closest('#btnLaunchPlayer')) {
          const item = Store.getItem(Store.state.currentItemId);
          if (item) {
            const target = Store.state.currentSubItemId ? (Store.getSubItem(Store.state.currentSubItemId) || item) : item;
            ModalService.openPlayer(target.steps || item.steps || [], target.title);
          }
          return;
        }

        // Subitem Card Click (don't trigger lightbox when clicking card)
        const subCard = e.target.closest('.subitem-card');
        if (subCard) {
          App.selectItem(subCard.dataset.catId, subCard.dataset.itemId, subCard.dataset.subId);
          return;
        }

        // Lightbox Trigger — gathers ALL lesson images for seamless Prev/Next gallery browsing!
        const trig = e.target.closest('.lightbox-trigger, .doc-img-card, .doc-body-container img, .gallery-thumbnail');
        if (trig) {
          const imgEl = trig.tagName === 'IMG' ? trig : trig.querySelector('img');
          const clickedSrc = trig.dataset.img || (imgEl && imgEl.getAttribute('src')) || '';
          const clickedCap = trig.dataset.caption || (imgEl && imgEl.alt) || 'Hình ảnh nghiệp vụ PCCC & CNCH';
          if (!clickedSrc) return;

          const allTriggers = Array.from(this.inner.querySelectorAll('.doc-body-container .lightbox-trigger, .steps-timeline .lightbox-trigger'));
          const gallery = [];
          const seenSrc = new Set();
          let startIdx = 0;

          allTriggers.forEach(t => {
            const im = t.tagName === 'IMG' ? t : t.querySelector('img');
            const s = t.dataset.img || (im && im.getAttribute('src'));
            const c = t.dataset.caption || (im && im.alt) || 'Hình ảnh nghiệp vụ';
            if (s && !seenSrc.has(s)) {
              seenSrc.add(s);
              if (s === clickedSrc) startIdx = gallery.length;
              gallery.push({ src: s, caption: c });
            }
          });

          ModalService.openLightbox(clickedSrc, clickedCap, gallery.length ? gallery : [{ src: clickedSrc, caption: clickedCap }], startIdx);
        }
      });
    },

    renderDashboard() {
      if (!this.inner) return;
      const totalLessons = Store.flatNav.length;
      const bmkList = Array.from(Store.state.bookmarks).map(id => Store.getItem(id)).filter(Boolean);
      const lastRecent = Store.state.recent.length ? Store.state.recent[0] : null;
      const catAccents = {
        cat_1: { accent: '#f59e0b', soft: 'rgba(245, 158, 11, 0.14)' },
        cat_2: { accent: '#ef4444', soft: 'rgba(239, 68, 68, 0.14)' },
        cat_3: { accent: '#10b981', soft: 'rgba(16, 185, 129, 0.14)' },
        cat_4: { accent: '#f97316', soft: 'rgba(249, 115, 22, 0.14)' },
        cat_5: { accent: '#06b6d4', soft: 'rgba(6, 182, 212, 0.14)' },
        cat_6: { accent: '#f43f5e', soft: 'rgba(244, 63, 94, 0.14)' },
        cat_7: { accent: '#38bdf8', soft: 'rgba(56, 189, 248, 0.14)' },
        cat_8: { accent: '#eab308', soft: 'rgba(234, 179, 8, 0.14)' }
      };

      const quickTopics = [
        { label: 'Thông tư 36/2025', icon: 'fa-solid fa-scale-balanced', cat: 'cat_1', item: 'tt36_ch1', sub: 'tt36_d1' },
        { label: 'Thông tư 37/2025', icon: 'fa-solid fa-gavel', cat: 'cat_1', item: 'tt37_ch1', sub: 'tt37_d1' },
        { label: '11 động tác thể lực', icon: 'fa-solid fa-dumbbell', cat: 'cat_3', item: 'tl_16', sub: '' },
        { label: '12 nút dây CNCH', icon: 'fa-solid fa-link', cat: 'cat_2', item: 'kn_33', sub: '' },
        { label: 'Sơ cấp cứu CPR', icon: 'fa-solid fa-kit-medical', cat: 'cat_2', item: 'kn_37', sub: '' },
        { label: '57 Phương tiện PCCC', icon: 'fa-solid fa-truck-fast', cat: 'cat_8', item: 'f_eq_1', sub: 'eq_1_1' }
      ];

      this.inner.innerHTML = `
        <div class="content-container content-fade-in">
          <div class="dashboard-hero">
            <div class="dashboard-hero-main">
              <div class="dashboard-hero-emblem-wrap">
                <img src="assets/icons/app-logo.png?v=26" alt="Phòng Cảnh sát PCCC và CNCH - Công an tỉnh Đắk Lắk" class="dashboard-hero-emblem">
              </div>
              <div class="dashboard-hero-copy">
                <div class="dashboard-hero-eyebrow"><i class="fa-solid fa-shield-halved"></i> ĐỘI 3 • PHÒNG PC07 • CÔNG AN TỈNH ĐẮK LẮK</div>
                <h2>Kho Tài Liệu Nghiệp Vụ Chữa Cháy &amp; CNCH</h2>
                <p>Tra cứu toàn văn 8 chuyên mục chuẩn hóa Cục C07 — Thông tư 36 &amp; 37/2025/TT-BCA, Công văn 1974, 41 kỹ thuật cá nhân, 18 bài thể lực, 29 đội hình, 54 bài chiến thuật và 57 tài liệu phương tiện.</p>
                <div class="dashboard-hero-actions">
                  <button class="btn-tactical btn-ai-launcher" id="btnDashOpenAi" style="padding:10px 18px;font-size:13.5px;">
                    <i class="fa-solid fa-wand-magic-sparkles"></i> Hỏi Trợ Lý AI Ngay
                  </button>
                  <button class="btn-tactical btn-hero-tree" id="btnDashOpenTree" type="button">
                    <i class="fa-solid fa-sitemap"></i> Mở Cây Thư Mục
                  </button>
                </div>
              </div>
            </div>
            <div class="dashboard-quick-topics">
              <span class="quick-topics-label"><i class="fa-solid fa-bolt"></i> Truy cập nhanh:</span>
              <div class="quick-topics-list">
                ${quickTopics.map(q => `
                  <button type="button" class="quick-topic-pill" data-nav-cat="${q.cat}" data-nav-item="${q.item}" data-nav-sub="${q.sub}">
                    <i class="${q.icon}"></i>
                    <span>${q.label}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          </div>

          ${lastRecent ? `
            <div class="dashboard-resume-bar" data-nav-cat="${lastRecent.catId}" data-nav-item="${lastRecent.itemId}" data-nav-sub="${lastRecent.subId || ''}">
              <div class="resume-bar-icon"><i class="fa-solid fa-book-open-reader"></i></div>
              <div class="resume-bar-body">
                <span class="resume-bar-eyebrow">Tiếp tục đọc bài gần nhất</span>
                <strong class="resume-bar-title">${Utils.escapeHtml(lastRecent.title)}</strong>
              </div>
              <span class="resume-bar-cta">Mở ngay <i class="fa-solid fa-arrow-right"></i></span>
            </div>
          ` : ''}

          <div class="dashboard-stats-row">
            <div class="stat-tile stat-tile-interactive" data-stat-action="cats" title="Xem 8 chuyên mục lớn">
              <div class="stat-tile-icon" style="background:rgba(239,68,68,0.14);color:#ef4444;"><i class="fa-solid fa-layer-group"></i></div>
              <div><div class="stat-tile-val">${Store.database.length}</div><div class="stat-tile-lbl">Chuyên mục lớn</div></div>
            </div>
            <div class="stat-tile stat-tile-interactive" data-stat-action="search" title="Tìm nhanh điều khoản & bài học">
              <div class="stat-tile-icon" style="background:rgba(245,158,11,0.14);color:#f59e0b;"><i class="fa-solid fa-book-open"></i></div>
              <div><div class="stat-tile-val">${totalLessons}</div><div class="stat-tile-lbl">Điều khoản &amp; Bài học</div></div>
            </div>
            <div class="stat-tile">
              <div class="stat-tile-icon" style="background:rgba(56,189,248,0.14);color:#38bdf8;"><i class="fa-solid fa-images"></i></div>
              <div><div class="stat-tile-val">${Store.totalPhotos.toLocaleString('vi-VN')}</div><div class="stat-tile-lbl">Hình ảnh minh họa</div></div>
            </div>
            <div class="stat-tile stat-tile-interactive" data-stat-action="bookmarks" title="Xem các mục đã đánh dấu">
              <div class="stat-tile-icon" style="background:rgba(16,185,129,0.14);color:#10b981;"><i class="fa-solid fa-star"></i></div>
              <div><div class="stat-tile-val">${bmkList.length}</div><div class="stat-tile-lbl">Mục đã đánh dấu</div></div>
            </div>
          </div>

          <div class="detail-section-title" style="margin-top:8px;">
            <i class="fa-solid fa-table-cells-large"></i> 8 Chuyên mục Tài liệu Nghiệp vụ
          </div>
          <div class="dashboard-grid">
            ${Store.database.map(cat => {
              const subTotal = cat.items.reduce((s, it) => s + (it.subItems ? it.subItems.length : 0), 0);
              const labelCount = subTotal > 0 ? `${cat.items.length} nhóm • ${subTotal} mục` : `${cat.items.length} bài học`;
              const theme = catAccents[cat.id] || { accent: '#ef4444', soft: 'rgba(239,68,68,0.14)' };
              return `
                <div class="dashboard-cat-card" data-cat-id="${cat.id}" style="--cat-accent:${theme.accent};--cat-accent-soft:${theme.soft};">
                  <div class="dash-card-top">
                    <div class="dash-card-icon"><i class="${cat.icon || 'fa-solid fa-folder'}"></i></div>
                    <span class="dash-card-count">${labelCount}</span>
                  </div>
                  <div class="dash-card-title">${Utils.escapeHtml(cat.title)}</div>
                  <div class="dash-card-desc">${Utils.escapeHtml(cat.description || '')}</div>
                  <div class="dash-card-foot"><span>Khám phá chuyên mục</span><i class="fa-solid fa-arrow-right-long"></i></div>
                </div>
              `;
            }).join('')}
          </div>

          ${Store.state.recent.length ? `
            <div class="detail-section-title"><i class="fa-solid fa-clock-rotate-left"></i> Vừa xem gần đây</div>
            <div class="ai-sources-grid" style="margin-bottom:20px;">
              ${Store.state.recent.slice(0, 6).map(r => `
                <div class="ai-source-card" data-nav-cat="${r.catId}" data-nav-item="${r.itemId}" data-nav-sub="${r.subId || ''}">
                  <div class="ai-source-cat">${Utils.escapeHtml((r.catTitle || '').split(':')[0])}</div>
                  <div class="ai-source-title">${Utils.escapeHtml(r.title)}</div>
                  <div class="ai-source-meta-row"><span class="ai-source-page-badge"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(r.pageRange || 'Toàn văn')}</span></div>
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${bmkList.length ? `
            <div class="detail-section-title" id="dashBookmarksSection"><i class="fa-solid fa-star" style="color:#fbbf24;"></i> Mục đã đánh dấu (${bmkList.length})</div>
            <div class="ai-sources-grid">
              ${bmkList.map(it => `
                <div class="ai-source-card" data-nav-cat="${it.catId}" data-nav-item="${it.id}" data-nav-sub="">
                  <div class="ai-source-cat">${Utils.escapeHtml(CONFIG.SHORT_CAT_LABELS[it.catId] || '')}</div>
                  <div class="ai-source-title">${Utils.escapeHtml(it.title)}</div>
                  <div class="ai-source-meta-row"><span class="ai-source-page-badge"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(it.pageRange || 'Toàn văn')}</span></div>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;
      this.panel.scrollTop = 0;
      if (this.progressBar) this.progressBar.style.width = '0%';
    },

    renderDetailView(cat, parentItem, target, subId) {
      if (!this.inner) return;
      const isBookmarked = Store.isBookmarked(parentItem.id);
      const steps = target.steps || [];
      const images = (target.images && target.images.length) ? target.images : (parentItem.images || []);
      const subItems = (target === parentItem) ? (parentItem.subItems || []) : [];
      const fullHtml = target.fullTextHtml || parentItem.fullTextHtml || '';
      const attachedFile = target.attachedFile || parentItem.attachedFile || null;
      const pageRange = target.pageRange || parentItem.pageRange || 'Toàn văn';
      const sourceDoc = target.sourceDoc || parentItem.sourceDoc || 'Tài liệu Huấn luyện Nghiệp vụ PCCC & CNCH';
      const sourceFile = target.sourceFile || parentItem.sourceFile || '';

      // Estimate reading time cleanly
      const wordCount = (target.paragraphs || []).join(' ').split(/\s+/).filter(Boolean).length;
      const readMin = Math.max(1, Math.round(wordCount / 220));
      const { prev, next } = Store.getPrevNext(cat.id, parentItem.id, subId);

      this.inner.innerHTML = `
        <div class="content-container content-fade-in">
          <!-- Clickable Breadcrumbs -->
          <div class="detail-breadcrumbs">
            <span class="crumb-link" data-go-home="1"><i class="fa-solid fa-house"></i> Tổng quan</span>
            <i class="fa-solid fa-chevron-right" style="font-size:9px;"></i>
            <span>${Utils.escapeHtml(cat.title.split(':')[0])}</span>
            ${parentItem.groupName ? `<i class="fa-solid fa-chevron-right" style="font-size:9px;"></i><span>${Utils.escapeHtml(parentItem.groupName)}</span>` : ''}
            <i class="fa-solid fa-chevron-right" style="font-size:9px;"></i>
            ${subId
              ? `<span class="crumb-link" data-nav-cat="${cat.id}" data-nav-item="${parentItem.id}" data-nav-sub="">${Utils.escapeHtml(parentItem.title)}</span><i class="fa-solid fa-chevron-right" style="font-size:9px;"></i><span class="current-crumb">${Utils.escapeHtml(target.title)}</span>`
              : `<span class="current-crumb">${Utils.escapeHtml(target.title)}</span>`}
          </div>

          <!-- Streamlined Hero Card with Real Per-Document Metadata -->
          <div class="item-hero-card">
            <div class="hero-header-row">
              <div class="hero-title-group">
                <h2>${Utils.escapeHtml(target.title)}</h2>
                <div class="hero-meta-tags">
                  <span class="tag-badge badge-amber"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(pageRange)}</span>
                  ${images.length > 0 ? `<span class="tag-badge badge-blue"><i class="fa-solid fa-images"></i> ${images.length} hình ảnh</span>` : ''}
                  ${steps.length > 0 ? `<span class="tag-badge badge-green"><i class="fa-solid fa-list-check"></i> ${steps.length} bước thực hành</span>` : ''}
                  ${wordCount > 40 ? `<span class="tag-badge badge-blue"><i class="fa-regular fa-clock"></i> ~${readMin} phút đọc</span>` : ''}
                </div>
              </div>
              <div class="hero-actions">
                ${attachedFile ? `
                  <a href="${attachedFile.url}" download="${attachedFile.name}" class="btn-tactical btn-open-file" title="Tải tệp gốc (${attachedFile.name})">
                    <i class="${attachedFile.type === 'xlsx' ? 'fa-solid fa-file-excel' : 'fa-solid fa-file-word'}"></i>
                    <span>Tải file ${attachedFile.type.toUpperCase()}</span>
                  </a>` : ''}
                ${steps.length > 0 ? `
                  <button class="btn-tactical btn-primary" id="btnLaunchPlayer" title="Trình chiếu từng bước thao tác">
                    <i class="fa-solid fa-play"></i> <span>Trình chiếu (${steps.length})</span>
                  </button>` : ''}
                <button class="btn-tactical btn-bookmark" data-item-id="${parentItem.id}" title="Đánh dấu bài học">
                  <i class="${isBookmarked ? 'fa-solid fa-star' : 'fa-regular fa-star'}" style="${isBookmarked ? 'color:#fbbf24;' : ''}"></i>
                  <span>${isBookmarked ? 'Đã lưu' : 'Đánh dấu'}</span>
                </button>
                <button class="btn-tactical btn-copy-text" title="Sao chép văn bản"><i class="fa-solid fa-copy"></i> Sao chép</button>
                <button class="btn-tactical btn-download-doc" title="Xuất giáo án (.txt)"><i class="fa-solid fa-file-arrow-down"></i> Xuất .txt</button>
                <button class="btn-tactical btn-print" title="In chuẩn A4"><i class="fa-solid fa-print"></i> In</button>
              </div>
            </div>
            ${target.summary ? `<p class="hero-summary-text">${Utils.escapeHtml(target.summary)}</p>` : ''}
          </div>

          <!-- Source Citation & Exact Page Banner -->
          <div class="doc-source-citation-badge">
            <div class="citation-badge-left">
              <i class="fa-solid fa-file-invoice" style="color:var(--cand-gold);"></i>
              <span><strong>Nguồn tài liệu gốc:</strong> ${Utils.escapeHtml(sourceDoc)}</span>
            </div>
            <div class="citation-badge-right">
              ${sourceFile ? `<span class="file-tag"><i class="fa-solid fa-file-lines"></i> ${Utils.escapeHtml(sourceFile)}</span>` : ''}
              <span class="page-tag"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(pageRange)}</span>
            </div>
          </div>

          <!-- Auto-generated On-Page Quick Section TOC placeholder -->
          <div id="onPageTocSlot"></div>

          <!-- Sub-items Visual Grid -->
          ${subItems.length > 0 ? `
            <div class="detail-section-title">
              <i class="fa-solid fa-layer-group" style="color:var(--cand-gold);"></i> Danh mục ${subItems.length} mục chi tiết (Nhấn để mở)
            </div>
            <div class="subitems-grid">
              ${subItems.map((sub, sIdx) => {
                const subImgs = sub.images || [];
                const subImg = subImgs.length ? subImgs[0] : (images.length ? images[0] : CONFIG.FALLBACK_IMAGE);
                return `
                  <div class="subitem-card" data-cat-id="${cat.id}" data-item-id="${parentItem.id}" data-sub-id="${sub.id}">
                    <div class="subitem-img-wrap">
                      <img src="${subImg}" class="subitem-card-image" alt="${Utils.escapeHtml(sub.title)}" loading="lazy" decoding="async" onerror="this.src='${CONFIG.FALLBACK_IMAGE}'">
                      <span class="subitem-index-badge">#${sIdx + 1}</span>
                      ${subImgs.length ? `<span class="subitem-photo-count"><i class="fa-solid fa-camera"></i> ${subImgs.length} ảnh</span>` : ''}
                    </div>
                    <div class="subitem-card-body">
                      <h4>${Utils.escapeHtml(sub.title)}</h4>
                      <p>${Utils.escapeHtml(sub.summary || '')}</p>
                      <div class="subitem-card-footer">
                        <span>${Utils.escapeHtml(sub.pageRange || 'Xem chi tiết')}</span>
                        <i class="fa-solid fa-arrow-right-long"></i>
                      </div>
                    </div>
                  </div>`;
              }).join('')}
            </div>` : ''}

          <!-- Full-Text Document Reader -->
          <div class="fulltext-document-reader">
            <div class="detail-section-title">
              <i class="fa-solid fa-book-open-reader"></i> Nội dung chi tiết tài liệu
            </div>
            ${attachedFile ? `
              <div class="doc-file-banner">
                <div class="doc-file-info">
                  <i class="${attachedFile.type === 'xlsx' ? 'fa-solid fa-file-excel' : 'fa-solid fa-file-word'}" style="font-size:24px;color:${attachedFile.type === 'xlsx' ? '#10b981' : '#38bdf8'};"></i>
                  <div>
                    <div style="font-weight:700;color:var(--text-primary);font-size:13.5px;">Tệp gốc đính kèm: ${Utils.escapeHtml(attachedFile.name)}</div>
                    <div style="font-size:12px;color:var(--text-secondary);">Toàn văn nội dung hiển thị ngay bên dưới hoặc tải về mở bằng ${attachedFile.type === 'xlsx' ? 'Excel' : 'Word'}.</div>
                  </div>
                </div>
                <a href="${attachedFile.url}" download="${attachedFile.name}" class="btn-tactical btn-open-file">
                  <i class="fa-solid fa-download"></i> Tải file gốc
                </a>
              </div>` : ''}
            <div class="doc-body-container" id="docBodyContainer">${fullHtml}</div>
          </div>

          <!-- Step-by-Step Timeline -->
          ${steps.length > 0 ? `
            <div class="detail-section-title">
              <i class="fa-solid fa-list-ol"></i> Tóm tắt trình tự thực hành (${steps.length} bước)
            </div>
            <div class="steps-timeline">
              ${steps.map((st, idx) => `
                <div class="step-card">
                  <div class="step-number-badge">${idx + 1}</div>
                  <div class="step-content-body">
                    <h3>${Utils.escapeHtml(st.stepTitle || `Bước ${idx + 1}`)}</h3>
                    <p>${st.stepContent || ''}</p>
                    ${st.images && st.images.length ? `
                      <div class="step-image-gallery">
                        ${st.images.map(img => `
                          <img src="${img}" class="gallery-thumbnail lightbox-trigger" alt="${Utils.escapeHtml(st.stepTitle || '')}" data-img="${img}" data-caption="${Utils.escapeHtml(st.stepTitle || '')}" loading="lazy" decoding="async" onerror="this.src='${CONFIG.FALLBACK_IMAGE}'">
                        `).join('')}
                      </div>` : ''}
                  </div>
                </div>`).join('')}
            </div>` : ''}

          <!-- Prev / Next Lesson Footer Navigation -->
          ${(prev || next) ? `
            <div class="lesson-prev-next-bar">
              ${prev ? `
                <button class="nav-lesson-btn prev" data-nav-cat="${prev.catId}" data-nav-item="${prev.itemId}" data-nav-sub="${prev.subId || ''}">
                  <span class="nav-lesson-dir"><i class="fa-solid fa-arrow-left"></i> Bài trước</span>
                  <span class="nav-lesson-title">${Utils.escapeHtml(prev.title)}</span>
                </button>` : '<div></div>'}
              ${next ? `
                <button class="nav-lesson-btn next" data-nav-cat="${next.catId}" data-nav-item="${next.itemId}" data-nav-sub="${next.subId || ''}">
                  <span class="nav-lesson-dir">Bài tiếp theo <i class="fa-solid fa-arrow-right"></i></span>
                  <span class="nav-lesson-title">${Utils.escapeHtml(next.title)}</span>
                </button>` : '<div></div>'}
            </div>` : ''}
        </div>
      `;

      this.buildOnPageToc();
      this.enhanceTablesForMobile();
      this.panel.scrollTop = 0;
      if (this.progressBar) this.progressBar.style.width = '0%';

      // Proactively cache current lesson's images into service-worker for Offline re-reads
      if (images.length && navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CACHE_URLS', urls: images });
      }
    },

    enhanceTablesForMobile() {
      const body = document.getElementById('docBodyContainer');
      if (!body) return;
      body.querySelectorAll('.doc-table-wrapper, .table-responsive-wrapper').forEach((wrap) => {
        const tbl = wrap.querySelector('table');
        if (!tbl) return;
        const rows = tbl.querySelectorAll('tr');
        let maxCols = 0;
        let hasColspan = false;
        rows.forEach((r) => {
          const cells = r.querySelectorAll('th, td');
          if (cells.length > maxCols) maxCols = cells.length;
          cells.forEach((c) => { if (c.colSpan > 1) hasColspan = true; });
        });
        // Compact 2-column key-value spec tables switch smoothly into stacked cards on small phones
        if (maxCols === 2 && !hasColspan && rows.length >= 2) {
          tbl.classList.add('table-mobile-cards');
        } else {
          // Multi-column tables enforce readable column widths inside horizontal-scroll wrapper (never character-squished!)
          tbl.classList.add(maxCols >= 6 ? 'table-xl-scroll' : 'table-wide-scroll');
          const hint = document.createElement('div');
          hint.className = 'table-swipe-hint visible';
          hint.innerHTML = '<i class="fa-solid fa-arrows-left-right"></i> Vuốt ngang để xem đầy đủ bảng';
          wrap.insertBefore(hint, tbl);
        }
      });
    },

    buildOnPageToc() {
      const slot = document.getElementById('onPageTocSlot');
      const body = document.getElementById('docBodyContainer');
      if (!slot || !body) return;
      const headings = Array.from(body.querySelectorAll('.doc-heading-h3, .doc-heading-h4'));
      if (headings.length < 3) return;

      const pills = headings.slice(0, 14).map((h, i) => {
        const hid = `doc_sec_${i}`;
        h.id = hid;
        const label = (h.textContent || '').trim();
        return `<button type="button" class="toc-pill" data-target-id="${hid}" title="${Utils.escapeHtml(label)}">${Utils.escapeHtml(label)}</button>`;
      });

      slot.innerHTML = `
        <div class="onpage-toc">
          <div class="onpage-toc-title"><i class="fa-solid fa-list"></i> Mục lục nhanh trong bài (${headings.length} phần)</div>
          <div class="onpage-toc-links">${pills.join('')}</div>
        </div>
      `;
    },

    handleCopyText(btn) {
      const docBody = document.getElementById('docBodyContainer');
      const text = docBody ? Utils.stripHtml(docBody.innerHTML) : '';
      if (!navigator.clipboard) return;
      navigator.clipboard.writeText(text).then(() => {
        btn.innerHTML = '<i class="fa-solid fa-check" style="color:var(--accent-green);"></i> Đã sao chép';
        setTimeout(() => { btn.innerHTML = '<i class="fa-solid fa-copy"></i> Sao chép'; }, 1800);
      });
    },

    handleDownloadDoc() {
      const item = Store.getItem(Store.state.currentItemId);
      if (!item) return;
      const target = Store.state.currentSubItemId ? (Store.getSubItem(Store.state.currentSubItemId) || item) : item;
      const docBody = document.getElementById('docBodyContainer');
      const textContent = docBody ? Utils.stripHtml(docBody.innerHTML) : '';
      const fullDoc =
        `========================================================================\n` +
        `TÀI LIỆU HUẤN LUYỆN NGHIỆP VỤ PCCC & CNCH\n` +
        `ĐƠN VỊ: ĐỘI 3 - PHÒNG PC07 - CÔNG AN TỈNH ĐẮK LẮK\n` +
        `NGUỒN: ${target.sourceDoc || item.sourceDoc || ''} (${target.pageRange || item.pageRange || ''})\n` +
        `========================================================================\n\n` +
        `${target.title.toUpperCase()}\n\n${textContent}\n`;
      const blob = new Blob([fullDoc], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `TaiLieu_${target.id || 'PCCC'}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  // ==========================================================================
  // 7. NOTEBOOKLM-STYLE AI KNOWLEDGE ASSISTANT (ZERO-BUG, FULL CITATION)
  // ==========================================================================
  const AiAssistantService = {
    DOM: {},
    recognition: null,
    isRecording: false,
    isSpeaking: false,
    currentSynthesisText: '',
    currentTopicName: '',

    init() {
      this.DOM = {
        modal: document.getElementById('aiAssistantModal'),
        queryInput: document.getElementById('aiQueryInput'),
        submitBtn: document.getElementById('btnAiSubmit'),
        voiceBtn: document.getElementById('btnAiVoice'),
        clearBtn: document.getElementById('btnAiClear'),
        welcomeState: document.getElementById('aiWelcomeState'),
        loadingState: document.getElementById('aiLoadingState'),
        answerCard: document.getElementById('aiAnswerCard'),
        topicTitle: document.getElementById('aiAnswerTopicTitle'),
        answerBody: document.getElementById('aiAnswerBody'),
        sourcesGrid: document.getElementById('aiSourcesGrid'),
        copyBtn: document.getElementById('btnAiCopy'),
        speakBtn: document.getElementById('btnAiSpeak'),
        exportBtn: document.getElementById('btnAiExport')
      };
      this.bindEvents();
      this.initVoiceRecognition();
    },

    bindEvents() {
      const D = this.DOM;
      const btnOpen = document.getElementById('btnOpenAiModal');
      if (btnOpen) {
        btnOpen.addEventListener('click', () => {
          const searchInput = document.getElementById('searchInput');
          this.openModal(searchInput ? searchInput.value : '');
        });
      }

      const closeBtn = document.getElementById('aiModalClose');
      if (closeBtn) closeBtn.addEventListener('click', () => this.closeModal());
      if (D.modal) {
        D.modal.addEventListener('click', (e) => {
          if (e.target === D.modal) this.closeModal();
        });
      }

      if (D.submitBtn) D.submitBtn.addEventListener('click', () => this.runSynthesis());
      if (D.clearBtn) {
        D.clearBtn.addEventListener('click', () => {
          if (D.queryInput) { D.queryInput.value = ''; D.queryInput.focus(); }
          this.showWelcome();
        });
      }
      if (D.queryInput) {
        D.queryInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            this.runSynthesis();
          }
        });
      }

      document.querySelectorAll('.ai-prompt-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          const prompt = chip.dataset.prompt || chip.textContent.trim();
          if (D.queryInput) D.queryInput.value = prompt;
          this.runSynthesis(prompt);
        });
      });

      if (D.copyBtn) D.copyBtn.addEventListener('click', () => this.handleCopy());
      if (D.speakBtn) D.speakBtn.addEventListener('click', () => this.handleSpeak());
      if (D.exportBtn) D.exportBtn.addEventListener('click', () => this.handleExport());

      // Delegated navigation click inside AI Answer & Sources
      if (D.modal) {
        D.modal.addEventListener('click', (e) => {
          const card = e.target.closest('[data-ai-cat]');
          if (card) {
            this.closeModal();
            App.selectItem(card.dataset.aiCat, card.dataset.aiItem, card.dataset.aiSub || null);
          }
        });
      }

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && D.modal && D.modal.classList.contains('active')) {
          this.closeModal();
        }
      });
    },

    initVoiceRecognition() {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) {
        if (this.DOM.voiceBtn) this.DOM.voiceBtn.style.display = 'none';
        return;
      }
      try {
        this.recognition = new SR();
        this.recognition.lang = 'vi-VN';
        this.recognition.continuous = false;
        this.recognition.interimResults = false;
        this.recognition.onstart = () => { this.isRecording = true; this.DOM.voiceBtn.classList.add('recording'); };
        this.recognition.onresult = (ev) => {
          const txt = ev.results[0][0].transcript;
          if (this.DOM.queryInput) this.DOM.queryInput.value = txt;
          this.runSynthesis(txt);
        };
        this.recognition.onerror = () => { this.isRecording = false; this.DOM.voiceBtn.classList.remove('recording'); };
        this.recognition.onend = () => { this.isRecording = false; this.DOM.voiceBtn.classList.remove('recording'); };
        if (this.DOM.voiceBtn) {
          this.DOM.voiceBtn.addEventListener('click', () => {
            if (this.isRecording) this.recognition.stop();
            else this.recognition.start();
          });
        }
      } catch (e) {}
    },

    openModal(prefill = '') {
      const D = this.DOM;
      if (!D.modal) return;
      D.modal.classList.add('active');
      if (D.queryInput) {
        if (prefill && prefill.trim()) {
          D.queryInput.value = prefill.trim();
          this.runSynthesis(prefill.trim());
        } else if (!D.queryInput.value.trim()) {
          this.showWelcome();
        }
        setTimeout(() => D.queryInput.focus(), 80);
      }
    },

    closeModal() {
      if (this.DOM.modal) this.DOM.modal.classList.remove('active');
      if (window.speechSynthesis && this.isSpeaking) {
        window.speechSynthesis.cancel();
        this.isSpeaking = false;
        if (this.DOM.speakBtn) this.DOM.speakBtn.innerHTML = '<i class="fa-solid fa-volume-high"></i> Đọc to';
      }
    },

    showWelcome() {
      const D = this.DOM;
      if (D.welcomeState) D.welcomeState.style.display = 'flex';
      if (D.loadingState) D.loadingState.style.display = 'none';
      if (D.answerCard) D.answerCard.style.display = 'none';
    },

    runSynthesis(customQuery = null) {
      const D = this.DOM;
      const q = (customQuery !== null ? customQuery : (D.queryInput ? D.queryInput.value : '')).trim();
      if (!q) { this.showWelcome(); return; }
      if (D.welcomeState) D.welcomeState.style.display = 'none';
      if (D.answerCard) D.answerCard.style.display = 'none';
      if (D.loadingState) D.loadingState.style.display = 'flex';
      setTimeout(() => this.executeSynthesis(q), 140);
    },

    executeSynthesis(query) {
      const D = this.DOM;
      const topMatches = Store.queryIndex(query, 6);
      const qTokens = Utils.normVN(query).split(' ').filter(t => t.length >= 2);
      this.currentTopicName = query;
      if (D.topicTitle) D.topicTitle.textContent = `Kết quả tra cứu: "${query}"`;

      if (!topMatches.length) {
        if (D.answerBody) {
          D.answerBody.innerHTML = `
            <div class="ai-key-box">
              <strong><i class="fa-solid fa-circle-info"></i> Không tìm thấy tài liệu trùng khớp trực tiếp cho "${Utils.escapeHtml(query)}"</strong>
              <p style="margin-top:6px;">Thử rút gọn từ khóa chính (ví dụ: <em>Thông tư 36</em>, <em>lăng A</em>, <em>băng bó</em>, <em>Lukas</em>, <em>nhà cao tầng</em>, <em>trên cao</em>...).</p>
            </div>`;
        }
        if (D.sourcesGrid) D.sourcesGrid.innerHTML = '';
        this.currentSynthesisText = `Không tìm thấy tài liệu trùng khớp cho: ${query}`;
        if (D.loadingState) D.loadingState.style.display = 'none';
        if (D.answerCard) D.answerCard.style.display = 'flex';
        return;
      }

      // Extract relevant paragraphs per matched document (preserving exact source + page!)
      const docExtracts = topMatches.map((m) => {
        const rankedParas = (m.paragraphs || [])
          .filter(p => p && p.length > 15)
          .map((p, idx) => {
            const pNorm = Utils.normVN(p);
            let hits = 0;
            qTokens.forEach(tok => { if (pNorm.includes(tok)) hits++; });
            return { p, hits, idx };
          })
          .sort((a, b) => (b.hits - a.hits) || (a.idx - b.idx));

        const chosen = [];
        const seenP = new Set();
        for (let i = 0; i < rankedParas.length && chosen.length < 5; i++) {
          if (rankedParas[i].hits > 0 || chosen.length < 2) {
            if (!seenP.has(rankedParas[i].p)) {
              seenP.add(rankedParas[i].p);
              chosen.push(rankedParas[i].p);
            }
          }
        }
        if (!chosen.length && m.summary) chosen.push(m.summary);
        return { match: m, paragraphs: chosen };
      });

      // Collect procedural steps from matched entries
      const allSteps = [];
      topMatches.slice(0, 3).forEach(m => {
        (m.steps || []).forEach(st => {
          if (st.stepTitle || st.stepContent) {
            allSteps.push({ source: m.title, page: m.pageRange, title: st.stepTitle, content: Utils.stripHtml(st.stepContent) });
          }
        });
      });

      // Build rich synthesis HTML
      let html = `
        <div class="ai-citation-box">
          <div class="ai-citation-box-header">
            <i class="fa-solid fa-file-circle-check"></i> CĂN CỨ TÀI LIỆU GỐC &amp; VỊ TRÍ SỐ TRANG CHÍNH XÁC (${topMatches.length} nguồn phù hợp)
          </div>
          <div class="ai-citation-list">
            ${topMatches.map((m, idx) => `
              <div class="ai-citation-item" data-ai-cat="${m.catId}" data-ai-item="${m.itemId}" data-ai-sub="${m.subId || ''}" title="Nhấn để mở trực tiếp tài liệu này">
                <div class="ai-citation-item-title">
                  <i class="fa-solid fa-book-bookmark" style="color:var(--cand-gold);"></i>
                  <span>[${idx + 1}] ${Utils.escapeHtml(m.sourceDoc || m.catTitle)} — <strong>${Utils.escapeHtml(m.title)}</strong></span>
                </div>
                <div class="ai-citation-item-tags">
                  <span class="ai-source-file-badge"><i class="fa-solid fa-file-lines"></i> ${Utils.escapeHtml(m.sourceFile || 'QUẢN LÝ NGHIỆP VỤ')}</span>
                  <span class="ai-source-page-badge"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(m.pageRange || 'Toàn văn')}</span>
                </div>
              </div>`).join('')}
          </div>
        </div>

        <h4><i class="fa-solid fa-align-left"></i> Toàn bộ nội dung liên quan trích xuất từ tài liệu gốc:</h4>
        ${docExtracts.map((ex, idx) => `
          <div class="ai-doc-extract-card">
            <div class="ai-doc-extract-head">
              <span class="ai-doc-extract-title">[${idx + 1}] ${Utils.escapeHtml(ex.match.title)}</span>
              <span class="ai-source-page-badge"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(ex.match.sourceFile)} • ${Utils.escapeHtml(ex.match.pageRange || 'Toàn văn')}</span>
            </div>
            <ul>
              ${ex.paragraphs.map(p => `<li>${Utils.highlightText(p, query)}</li>`).join('')}
            </ul>
          </div>`).join('')}
      `;

      if (allSteps.length) {
        html += `
          <h4><i class="fa-solid fa-person-running" style="color:var(--accent-blue);"></i> Trình tự các bước thực hành / triển khai liên quan:</h4>
          <ol>
            ${allSteps.slice(0, 10).map(s => `<li><strong>${Utils.escapeHtml(s.title || 'Bước')}:</strong> ${Utils.highlightText(s.content, query)} <em style="color:var(--cand-gold);font-size:12px;">(${Utils.escapeHtml(s.page)})</em></li>`).join('')}
          </ol>`;
      }

      if (D.answerBody) D.answerBody.innerHTML = html;

      // Plain text export
      this.currentSynthesisText =
        `TỔNG HỢP TRI THỨC NGHIỆP VỤ PCCC & CNCH (TRỢ LÝ AI)\n` +
        `TỪ KHÓA TRA CỨU: ${query.toUpperCase()}\n` +
        `========================================================================\n\n` +
        `I. CĂN CỨ TÀI LIỆU GỐC & SỐ TRANG CHÍNH XÁC:\n` +
        topMatches.map((m, i) => `  ${i + 1}. ${m.sourceDoc} | ${m.title}\n     Tệp: ${m.sourceFile} | Vị trí: ${m.pageRange}`).join('\n') + `\n\n` +
        `II. TOÀN BỘ NỘI DUNG LIÊN QUAN:\n` +
        docExtracts.map((ex, i) => `\n[${i + 1}] ${ex.match.title} (${ex.match.sourceFile} - ${ex.match.pageRange}):\n- ` + ex.paragraphs.join('\n- ')).join('\n') +
        (allSteps.length ? `\n\nIII. TRÌNH TỰ THAO TÁC LIÊN QUAN:\n` + allSteps.slice(0, 10).map((s, i) => `${i + 1}. ${s.title}: ${s.content} (${s.page})`).join('\n') : '') +
        `\n\n========================================================================\nĐội 3 - Phòng PC07 - Công an tỉnh Đắk Lắk\n`;

      if (D.sourcesGrid) {
        D.sourcesGrid.innerHTML = topMatches.map(m => `
          <div class="ai-source-card" data-ai-cat="${m.catId}" data-ai-item="${m.itemId}" data-ai-sub="${m.subId || ''}">
            <div class="ai-source-cat"><i class="fa-solid fa-tag"></i> ${Utils.escapeHtml(m.catTitle.split(':')[0])}</div>
            <div class="ai-source-title">${Utils.escapeHtml(m.title)}</div>
            <div class="ai-source-meta-row">
              <span class="ai-source-file-badge"><i class="fa-solid fa-file-lines"></i> ${Utils.escapeHtml(m.sourceFile || '')}</span>
              <span class="ai-source-page-badge"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(m.pageRange || 'Toàn văn')}</span>
            </div>
            <div class="ai-source-snippet">${Utils.escapeHtml(m.summary || 'Nhấn để mở toàn văn bài học...')}</div>
          </div>`).join('');
      }

      if (D.loadingState) D.loadingState.style.display = 'none';
      if (D.answerCard) D.answerCard.style.display = 'flex';
    },

    handleCopy() {
      if (!this.currentSynthesisText || !navigator.clipboard) return;
      navigator.clipboard.writeText(this.currentSynthesisText).then(() => {
        if (this.DOM.copyBtn) {
          this.DOM.copyBtn.innerHTML = '<i class="fa-solid fa-check" style="color:var(--accent-green);"></i> Đã sao chép';
          setTimeout(() => { this.DOM.copyBtn.innerHTML = '<i class="fa-solid fa-copy"></i> Sao chép'; }, 1800);
        }
      });
    },

    handleSpeak() {
      if (!window.speechSynthesis) return;
      if (this.isSpeaking) {
        window.speechSynthesis.cancel();
        this.isSpeaking = false;
        if (this.DOM.speakBtn) this.DOM.speakBtn.innerHTML = '<i class="fa-solid fa-volume-high"></i> Đọc to';
        return;
      }
      const utter = new SpeechSynthesisUtterance(this.currentSynthesisText.slice(0, 3500));
      utter.lang = 'vi-VN';
      utter.onstart = () => { this.isSpeaking = true; this.DOM.speakBtn.innerHTML = '<i class="fa-solid fa-stop" style="color:var(--primary-red);"></i> Dừng'; };
      utter.onend = utter.onerror = () => { this.isSpeaking = false; this.DOM.speakBtn.innerHTML = '<i class="fa-solid fa-volume-high"></i> Đọc to'; };
      window.speechSynthesis.speak(utter);
    },

    handleExport() {
      if (!this.currentSynthesisText) return;
      const blob = new Blob([this.currentSynthesisText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `TongHop_AI_${(this.currentTopicName || 'PCCC').replace(/\s+/g, '_').slice(0, 40)}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  // ==========================================================================
  // 8. LIVE SEARCH DROPDOWN CONTROLLER (KEEPS SIDEBAR TREE 100% INTACT!)
  // ==========================================================================
  const SearchController = {
    activeIdx: -1,
    currentResults: [],

    init() {
      const searchInput = document.getElementById('searchInput');
      const clearBtn = document.getElementById('btnClearSearch');
      const shortcutBadge = document.getElementById('searchShortcutBadge');
      const dropdown = document.getElementById('searchLiveDropdown');
      const dropdownBody = document.getElementById('searchDropdownBody');
      const countEl = document.getElementById('searchResultCount');
      const btnAiAsk = document.getElementById('btnDropdownAiAsk');

      if (!searchInput || !dropdown || !dropdownBody) return;

      const syncClearUi = () => {
        const hasVal = searchInput.value.trim().length > 0;
        if (clearBtn) clearBtn.style.display = hasVal ? 'flex' : 'none';
        if (shortcutBadge) shortcutBadge.style.display = hasVal ? 'none' : 'inline-block';
      };

      const renderResults = (query) => {
        const q = (query || '').trim();
        syncClearUi();
        if (!q) {
          dropdown.style.display = 'none';
          this.currentResults = [];
          this.activeIdx = -1;
          return;
        }

        const results = Store.queryIndex(q, 10);
        const qTokens = Utils.normVN(q).split(' ').filter(t => t.length >= 2);
        this.currentResults = results;
        this.activeIdx = -1;

        if (countEl) {
          countEl.innerHTML = `<strong>${results.length}</strong> kết quả cho <em>"${Utils.escapeHtml(q)}"</em>`;
        }

        if (!results.length) {
          dropdownBody.innerHTML = `
            <div class="search-dropdown-empty">
              <i class="fa-solid fa-magnifying-glass" style="font-size:22px;color:var(--cand-gold);margin-bottom:8px;display:block;"></i>
              Không tìm thấy kết quả khớp trực tiếp cho <strong>"${Utils.escapeHtml(q)}"</strong>.<br>
              Nhấn <strong>Enter</strong> hoặc nút <strong>Tổng hợp bằng Trợ lý AI</strong> để mở rộng tra cứu.
            </div>`;
        } else {
          dropdownBody.innerHTML = results.map((m, idx) => {
            const snippet = Utils.findBestSnippet(m.paragraphs, m.summary, qTokens);
            return `
              <div class="search-dropdown-item" data-idx="${idx}" data-cat-id="${m.catId}" data-item-id="${m.itemId}" data-sub-id="${m.subId || ''}" role="option">
                <div class="dropdown-item-top">
                  <span class="dropdown-item-cat"><i class="fa-solid fa-tag"></i> ${Utils.escapeHtml(m.catTitle.split(':')[0])}</span>
                  <div class="dropdown-item-tags">
                    <span class="dropdown-file-badge"><i class="fa-solid fa-file-lines"></i> ${Utils.escapeHtml(m.sourceFile || 'QUẢN LÝ NGHIỆP VỤ')}</span>
                    <span class="dropdown-page-badge"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(m.pageRange || 'Toàn văn')}</span>
                  </div>
                </div>
                <div class="dropdown-item-title">${Utils.highlightText(m.title, q)}</div>
                <div class="dropdown-item-snippet">${Utils.highlightText(snippet, q)}</div>
              </div>`;
          }).join('');
        }

        dropdown.style.display = 'flex';
      };

      const updateHighlight = () => {
        const items = dropdownBody.querySelectorAll('.search-dropdown-item');
        items.forEach((el, i) => {
          el.classList.toggle('active', i === this.activeIdx);
          if (i === this.activeIdx) el.scrollIntoView({ block: 'nearest' });
        });
      };

      // Delegated click inside dropdown
      dropdownBody.addEventListener('click', (e) => {
        const el = e.target.closest('.search-dropdown-item');
        if (!el) return;
        dropdown.style.display = 'none';
        App.selectItem(el.dataset.catId, el.dataset.itemId, el.dataset.subId || null);
      });

      searchInput.addEventListener('input', Utils.debounce((e) => renderResults(e.target.value), CONFIG.DEBOUNCE_DELAY));
      searchInput.addEventListener('focus', () => {
        if (searchInput.value.trim()) renderResults(searchInput.value);
      });

      searchInput.addEventListener('keydown', (e) => {
        if (dropdown.style.display !== 'none' && this.currentResults.length) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            this.activeIdx = (this.activeIdx + 1) % this.currentResults.length;
            updateHighlight();
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            this.activeIdx = (this.activeIdx - 1 + this.currentResults.length) % this.currentResults.length;
            updateHighlight();
            return;
          }
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          if (this.activeIdx >= 0 && this.currentResults[this.activeIdx]) {
            const m = this.currentResults[this.activeIdx];
            dropdown.style.display = 'none';
            App.selectItem(m.catId, m.itemId, m.subId || null);
          } else {
            const val = searchInput.value.trim();
            dropdown.style.display = 'none';
            if (val) AiAssistantService.openModal(val);
          }
        } else if (e.key === 'Escape') {
          dropdown.style.display = 'none';
          searchInput.blur();
        }
      });

      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          searchInput.value = '';
          renderResults('');
          searchInput.focus();
        });
      }

      if (btnAiAsk) {
        btnAiAsk.addEventListener('click', () => {
          const val = searchInput.value.trim();
          dropdown.style.display = 'none';
          AiAssistantService.openModal(val);
        });
      }

      document.addEventListener('click', (e) => {
        if (!searchInput.contains(e.target) && !dropdown.contains(e.target)) {
          dropdown.style.display = 'none';
        }
      });
    }
  };

  // ==========================================================================
  // 9. MASTER APP CONTROLLER (PREFERENCES, SIDEBAR DRAWER, ROUTING)
  // ==========================================================================
  const App = {
    fontSize: 15,

    init() {
      this.restorePreferences();
      Store.init();
      TreeController.init();
      ContentController.init();
      ModalService.init();
      AiAssistantService.init();
      SearchController.init();

      this.bindUiControls();
      this.initMobileAndPwa();
      this.updateFooterStats();

      // Support PWA homescreen shortcuts (#ai / #home)
      const hash = window.location.hash;
      if (hash === '#home') {
        this.showDashboard();
        return;
      }

      // Open last viewed item or default TT36 Điều 1
      let restored = false;
      try {
        const last = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEYS.LAST_VIEW) || 'null');
        if (last && Store.getCategory(last.catId) && Store.getItem(last.itemId)) {
          this.selectItem(last.catId, last.itemId, last.subId || null);
          restored = true;
        }
      } catch (e) {}
      if (!restored) {
        this.selectItem(CONFIG.DEFAULT_CAT_ID, CONFIG.DEFAULT_ITEM_ID, CONFIG.DEFAULT_SUBITEM_ID);
      }

      if (hash === '#ai') {
        setTimeout(() => AiAssistantService.openModal(), 200);
      }
    },

    initMobileAndPwa() {
      // 1. Cleanly migrate off legacy sw.js & register Offline Service Worker V8 (Network-First for data.js!)
      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          const cleanups = regs
            .filter((r) => r.active && r.active.scriptURL && /\/sw\.js(\?|$)/i.test(r.active.scriptURL))
            .map((r) => r.unregister());
          return Promise.all(cleanups);
        }).catch(() => {}).finally(() => {
          navigator.serviceWorker.register('./service-worker.js?v=14').then((reg) => {
            reg.update().catch(() => {});
            const st = document.getElementById('offlineStatusText');
            if (st) st.textContent = 'Sẵn sàng tra cứu Offline 100% không cần mạng!';
          }).catch(() => {});
        });
      }

      // 1B. Self-diagnostic: detect if user moved standalone .html away from its assets/ folder
      this._imgFailCount = 0;
      this._missingAssetBannerShown = false;
      document.addEventListener('error', (ev) => {
        const t = ev.target;
        if (!t || t.tagName !== 'IMG' || this._missingAssetBannerShown) return;
        const src = t.getAttribute('src') || '';
        if (src.startsWith('assets/images/') && !src.includes('pccc_placeholder.svg')) {
          this._imgFailCount += 1;
          if (this._imgFailCount >= 3) {
            this._missingAssetBannerShown = true;
            const alertEl = document.createElement('div');
            alertEl.className = 'assets-missing-alert';
            alertEl.innerHTML =
              '<i class="fa-solid fa-triangle-exclamation"></i>' +
              '<div><strong>Không tìm thấy thư mục hình ảnh <code>assets/images/</code> cùng cấp với file HTML!</strong><br>' +
              'Nếu bạn đang mở file <code>TAILIEUCCVACNCH.html</code> hoặc <code>index.html</code> trên máy tính, hãy giữ nguyên file nằm trong đúng thư mục <code>TAILIEUCCVACNCH</code> (cùng thư mục <code>assets</code>), hoặc tải lại trang (<code>Ctrl + F5</code>) nếu đang mở bản web.</div>' +
              '<button type="button" onclick="this.parentElement.remove()">Đã hiểu</button>';
            document.body.appendChild(alertEl);
          }
        }
      }, true);

      // 2. Capture native Android/Chrome Install Prompt
      let deferredPrompt = null;
      const btnInstall = document.getElementById('btnPwaInstall');
      const banner = document.getElementById('pwaInstallBanner');
      const btnBannerInstall = document.getElementById('btnBannerInstall');
      const btnBannerDismiss = document.getElementById('btnBannerDismiss');
      const bannerSub = document.getElementById('pwaBannerSub');

      const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
      const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      let bannerDismissed = false;
      try { bannerDismissed = sessionStorage.getItem('pccc_pwa_banner_dismissed') === '1'; } catch (e) {}

      const maybeShowInstallBanner = () => {
        if (!banner || isStandalone || bannerDismissed) return;
        if (window.innerWidth <= 768) {
          if (isIOS && bannerSub) {
            bannerSub.textContent = 'Nhấn Chia sẻ → Thêm vào MH chính (Offline 100%)';
          }
          banner.style.display = 'flex';
        }
      };

      window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        if (btnInstall) btnInstall.style.display = 'inline-flex';
        maybeShowInstallBanner();
      });

      // Show subtle install notification on mobile viewports (iOS & Android browsers)
      setTimeout(maybeShowInstallBanner, 1200);

      const triggerInstallOrGuide = async () => {
        if (deferredPrompt) {
          deferredPrompt.prompt();
          await deferredPrompt.userChoice;
          deferredPrompt = null;
          if (btnInstall) btnInstall.style.display = 'none';
          if (banner) banner.style.display = 'none';
        } else {
          if (banner) banner.style.display = 'none';
          openMobModal();
        }
      };

      if (btnInstall) btnInstall.addEventListener('click', triggerInstallOrGuide);
      if (btnBannerInstall) btnBannerInstall.addEventListener('click', triggerInstallOrGuide);
      if (btnBannerDismiss) {
        btnBannerDismiss.addEventListener('click', () => {
          if (banner) banner.style.display = 'none';
          bannerDismissed = true;
          try { sessionStorage.setItem('pccc_pwa_banner_dismissed', '1'); } catch (e) {}
        });
      }

      // 3. Mobile Install & Quick Settings Sheet
      const mobModal = document.getElementById('mobileAppModal');
      const openMobModal = () => { if (mobModal) mobModal.classList.add('active'); };
      const closeMobModal = () => { if (mobModal) mobModal.classList.remove('active'); };

      const btnOpenHeader = document.getElementById('btnOpenMobileModal');
      const btnCloseMob = document.getElementById('mobileModalClose');
      if (btnOpenHeader) btnOpenHeader.addEventListener('click', openMobModal);
      if (btnCloseMob) btnCloseMob.addEventListener('click', closeMobModal);
      if (mobModal) {
        mobModal.addEventListener('click', (e) => { if (e.target === mobModal) closeMobModal(); });
      }

      // Mobile sheet quick display controls
      const mobTheme = document.getElementById('mobBtnTheme');
      const mobDec = document.getElementById('mobBtnFontDec');
      const mobInc = document.getElementById('mobBtnFontInc');
      if (mobTheme) mobTheme.addEventListener('click', () => document.getElementById('btnThemeToggle')?.click());
      if (mobDec) mobDec.addEventListener('click', () => document.getElementById('btnFontDec')?.click());
      if (mobInc) mobInc.addEventListener('click', () => document.getElementById('btnFontInc')?.click());

      // One-tap Share with Team (native iOS/Android Share Sheet or clipboard fallback)
      const btnShare = document.getElementById('btnShareTeam');
      if (btnShare) {
        btnShare.addEventListener('click', async () => {
          const shareUrl = location.protocol.startsWith('http') ? location.href.split('#')[0] : 'https://classy-klepon-4c6bda.netlify.app/';
          const shareData = {
            title: 'TÀI LIỆU CC VÀ CNCH — Đội 3 PC07 Đắk Lắk',
            text: 'Ứng dụng tra cứu tài liệu Chữa cháy & CNCH (8 chuyên mục + Trợ lý AI, chạy Offline trên điện thoại):',
            url: shareUrl
          };
          if (navigator.share) {
            try { await navigator.share(shareData); return; } catch (e) {}
          }
          if (navigator.clipboard) {
            await navigator.clipboard.writeText(shareUrl);
            btnShare.innerHTML = '<i class="fa-solid fa-check"></i> Đã sao chép link gửi nhóm!';
            setTimeout(() => { btnShare.innerHTML = '<i class="fa-solid fa-share-nodes"></i> Chia sẻ link cho đồng đội'; }, 2200);
          }
        });
      }

      // One-tap Refresh App Cache & Data (for officers updating on mobile)
      const btnRefreshCache = document.getElementById('btnRefreshAppCache');
      if (btnRefreshCache) {
        btnRefreshCache.addEventListener('click', async () => {
          btnRefreshCache.disabled = true;
          btnRefreshCache.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang tải phiên bản mới nhất...';
          try {
            if ('caches' in window) {
              const keys = await caches.keys();
              await Promise.all(keys.map(k => caches.delete(k)));
            }
            if ('serviceWorker' in navigator) {
              const regs = await navigator.serviceWorker.getRegistrations();
              await Promise.all(regs.map(r => r.update().catch(() => {})));
            }
          } catch (e) {}
          location.reload();
        });
      }

      // Native-feel swipe-left gesture on mobile folder drawer to close smoothly
      const sidebarEl = document.getElementById('sidebarPanel');
      if (sidebarEl) {
        let touchStartX = 0;
        let touchStartY = 0;
        sidebarEl.addEventListener('touchstart', (e) => {
          if (e.touches.length === 1) {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
          }
        }, { passive: true });
        sidebarEl.addEventListener('touchend', (e) => {
          if (!document.body.classList.contains('mobile-sidebar-open') || !e.changedTouches.length) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          const dy = Math.abs(e.changedTouches[0].clientY - touchStartY);
          if (dx < -65 && dy < 60) {
            document.body.classList.remove('mobile-sidebar-open');
            const mobTreeBtn = document.getElementById('mobTabTree');
            if (mobTreeBtn) mobTreeBtn.classList.remove('active');
          }
        }, { passive: true });
      }

      // 4. iOS-Style Mobile Bottom Tab Bar wiring
      const mobHome = document.getElementById('mobTabHome');
      const mobTree = document.getElementById('mobTabTree');
      const mobSearch = document.getElementById('mobTabSearch');
      const mobAi = document.getElementById('mobTabAi');
      const mobApp = document.getElementById('mobTabApp');

      const setActiveTab = (activeBtn) => {
        document.querySelectorAll('.mob-tab-btn').forEach(b => b.classList.toggle('active', b === activeBtn));
      };

      const closeSidebarDrawer = () => {
        document.body.classList.remove('mobile-sidebar-open');
        if (mobTree) mobTree.classList.remove('active');
      };

      const btnCloseMobSidebar = document.getElementById('btnCloseSidebarMobile');
      if (btnCloseMobSidebar) {
        btnCloseMobSidebar.addEventListener('click', (e) => {
          e.stopPropagation();
          closeSidebarDrawer();
        });
      }

      if (mobHome) mobHome.addEventListener('click', () => {
        closeSidebarDrawer();
        setActiveTab(mobHome);
        this.showDashboard();
      });
      if (mobTree) mobTree.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        // Close search dropdown & clear desktop-collapse so mobile drawer always slides out cleanly
        if (typeof SearchService !== 'undefined' && SearchService.hideDropdown) {
          SearchService.hideDropdown();
        }
        document.body.classList.remove('sidebar-collapsed');
        const isNowOpen = document.body.classList.toggle('mobile-sidebar-open');
        setActiveTab(isNowOpen ? mobTree : null);
      });
      if (mobSearch) mobSearch.addEventListener('click', () => {
        closeSidebarDrawer();
        setActiveTab(mobSearch);
        const si = document.getElementById('searchInput');
        if (si) { si.focus(); si.select(); }
      });
      if (mobAi) mobAi.addEventListener('click', () => {
        closeSidebarDrawer();
        setActiveTab(mobAi);
        AiAssistantService.openModal();
      });
      if (mobApp) mobApp.addEventListener('click', () => {
        closeSidebarDrawer();
        setActiveTab(mobApp);
        openMobModal();
      });
    },

    restorePreferences() {
      try {
        const theme = localStorage.getItem(CONFIG.STORAGE_KEYS.THEME);
        if (theme === 'light') document.body.classList.add('light-theme');
        const fs = parseInt(localStorage.getItem(CONFIG.STORAGE_KEYS.FONT_SIZE), 10);
        if (fs >= 13 && fs <= 20) {
          this.fontSize = fs;
          document.documentElement.style.setProperty('--doc-font-size', `${fs}px`);
        }
      } catch (e) {}
      this.syncThemeIcon();
    },

    syncThemeIcon() {
      const isLight = document.body.classList.contains('light-theme');
      const cls = isLight ? 'fa-solid fa-moon' : 'fa-solid fa-sun';
      const icon = document.getElementById('themeToggleIcon');
      const fabIcon = document.getElementById('fabThemeIcon');
      if (icon) icon.className = cls;
      if (fabIcon) fabIcon.className = cls;
    },

    toastTimer: null,
    showToast(msg) {
      const el = document.getElementById('readerToast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
    },

    bindUiControls() {
      // Sidebar toggle (responsive: mobile drawer vs desktop collapse)
      const toggleBtn = document.getElementById('btnToggleSidebar');
      const backdrop = document.getElementById('sidebarBackdrop');
      const toggleSidebar = () => {
        if (window.innerWidth <= 1024) {
          if (typeof SearchService !== 'undefined' && SearchService.hideDropdown) {
            SearchService.hideDropdown();
          }
          document.body.classList.remove('sidebar-collapsed');
          const isOpen = document.body.classList.toggle('mobile-sidebar-open');
          const mobTreeBtn = document.getElementById('mobTabTree');
          if (mobTreeBtn) mobTreeBtn.classList.toggle('active', isOpen);
        } else {
          document.body.classList.toggle('sidebar-collapsed');
        }
      };
      if (toggleBtn) toggleBtn.addEventListener('click', toggleSidebar);
      if (backdrop) backdrop.addEventListener('click', () => {
        document.body.classList.remove('mobile-sidebar-open');
        const mobTreeBtn = document.getElementById('mobTabTree');
        if (mobTreeBtn) mobTreeBtn.classList.remove('active');
      });

      // Home / Overview triggers (instant, zero reload!)
      const btnHome = document.getElementById('btnQuickHome');
      const brandTrigger = document.getElementById('brandHomeTrigger');
      if (btnHome) btnHome.addEventListener('click', () => this.showDashboard());
      if (brandTrigger) brandTrigger.addEventListener('click', () => this.showDashboard());

      // Theme Toggle (Header + Floating Dock)
      const toggleTheme = () => {
        document.body.classList.toggle('light-theme');
        const isLight = document.body.classList.contains('light-theme');
        try { localStorage.setItem(CONFIG.STORAGE_KEYS.THEME, isLight ? 'light' : 'dark'); } catch (e) {}
        this.syncThemeIcon();
        this.showToast(isLight ? 'Đã bật Chế độ Sáng (ban ngày)' : 'Đã bật Chế độ Tối (bảo vệ mắt)');
      };
      const btnTheme = document.getElementById('btnThemeToggle');
      const fabTheme = document.getElementById('fabThemeToggle');
      if (btnTheme) btnTheme.addEventListener('click', toggleTheme);
      if (fabTheme) fabTheme.addEventListener('click', toggleTheme);

      // Font Size Controls (Header + Floating Dock)
      const setFont = (delta) => {
        this.fontSize = Math.max(13, Math.min(22, this.fontSize + delta));
        document.documentElement.style.setProperty('--doc-font-size', `${this.fontSize}px`);
        try { localStorage.setItem(CONFIG.STORAGE_KEYS.FONT_SIZE, String(this.fontSize)); } catch (e) {}
        this.showToast(`Cỡ chữ đọc: ${this.fontSize}px`);
      };
      const btnDec = document.getElementById('btnFontDec');
      const btnInc = document.getElementById('btnFontInc');
      const fabDec = document.getElementById('fabFontDec');
      const fabInc = document.getElementById('fabFontInc');
      if (btnDec) btnDec.addEventListener('click', () => setFont(-1));
      if (btnInc) btnInc.addEventListener('click', () => setFont(1));
      if (fabDec) fabDec.addEventListener('click', () => setFont(-1));
      if (fabInc) fabInc.addEventListener('click', () => setFont(1));

      // Floating Reader Dock Expand / Collapse Toggle ("Aa")
      const fabDock = document.getElementById('floatingReaderDock');
      const fabToggle = document.getElementById('fabToggleToolbar');
      if (fabDock && fabToggle) {
        fabToggle.addEventListener('click', (e) => {
          e.stopPropagation();
          const isOpen = fabDock.classList.toggle('open');
          fabToggle.setAttribute('aria-expanded', String(isOpen));
        });
        document.addEventListener('click', (e) => {
          if (!fabDock.contains(e.target) && fabDock.classList.contains('open')) {
            fabDock.classList.remove('open');
            fabToggle.setAttribute('aria-expanded', 'false');
          }
        });
      }

      // Global Shortcuts
      window.addEventListener('keydown', (e) => {
        const tag = (document.activeElement && document.activeElement.tagName) || '';
        const inInput = (tag === 'INPUT' || tag === 'TEXTAREA');

        if (e.ctrlKey && e.key.toLowerCase() === 'k') {
          e.preventDefault();
          const searchInput = document.getElementById('searchInput');
          if (searchInput) { searchInput.focus(); searchInput.select(); }
        } else if (e.key === '/' && !inInput) {
          e.preventDefault();
          const searchInput = document.getElementById('searchInput');
          if (searchInput) searchInput.focus();
        } else if (e.key.toLowerCase() === 'b' && !inInput && !e.ctrlKey && !e.metaKey) {
          toggleSidebar();
        }
      });
    },

    updateFooterStats() {
      const el = document.getElementById('footerStats');
      if (!el) return;
      el.innerHTML = `<span class="footer-badge"><i class="fa-solid fa-circle-check"></i> ${Store.database.length} Chuyên mục • ${Store.flatNav.length} tài liệu • ${Store.totalPhotos.toLocaleString('vi-VN')} hình ảnh</span>`;
    },

    showDashboard() {
      Store.state.currentView = 'dashboard';
      document.body.classList.remove('mobile-sidebar-open');
      const mobTreeBtn = document.getElementById('mobTabTree');
      if (mobTreeBtn) mobTreeBtn.classList.remove('active');
      ContentController.renderDashboard();
    },

    selectItem(catId, itemId, subId = null) {
      const cat = Store.getCategory(catId);
      const item = Store.getItem(itemId);
      if (!cat || !item) return;

      const target = subId ? (Store.getSubItem(subId) || item) : item;
      Store.state.currentView = 'detail';
      Store.state.currentCatId = catId;
      Store.state.currentItemId = itemId;
      Store.state.currentSubItemId = subId || null;

      Store.recordRecent(catId, itemId, subId, target.title, cat.title, target.pageRange || item.pageRange);
      ContentController.renderDetailView(cat, item, target, subId);
      TreeController.updateActiveClasses();
      document.body.classList.remove('mobile-sidebar-open');
      const mobTreeBtn = document.getElementById('mobTabTree');
      if (mobTreeBtn) mobTreeBtn.classList.remove('active');
    }
  };

  window.PCCC_APP = App;
  document.addEventListener('DOMContentLoaded', () => App.init());
})(window, document);
