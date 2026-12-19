/**
 * TÀI LIỆU CC VÀ CNCH — Pro Tactical Knowledge & Role-Aware AI Retrieval Engine (V9)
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

    /**
     * Punctuation-free search normalizer so "can bo chien si" matches "cán bộ, chiến sĩ"
     */
    normSearch(str) {
      if (!str) return '';
      return String(str)
        .toLowerCase()
        .replace(/đ/g, 'd')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    },

    STOP_WORDS: new Set([
      'cua', 'la', 'gi', 'cac', 'nhung', 'trong', 've', 'cho', 'voi', 'tai', 'o',
      'khi', 'nao', 'nhu', 'the', 'theo', 'duoc', 'bi', 'co', 'va', 'hoac', 'hay',
      'de', 'nham', 'do', 'boi', 'tu', 'den', 'nay', 'ay', 'mot', 'se', 'da', 'dang',
      'van', 'con', 'rat', 'qua', 'toi', 'biet', 'xem', 'giup', 've', 'bang', 'nhu'
    ]),

    SYNONYM_GROUPS: [
      ['cbcs', 'can bo chien si', 'can bo chien sy'],
      ['pccc', 'phong chay chua chay', 'phong chay va chua chay'],
      ['cnch', 'cuu nan cuu ho', 'cuu nan va cuu ho'],
      ['cc', 'chua chay'],
      ['cand', 'cong an nhan dan'],
      ['bca', 'bo cong an'],
      ['c07', 'cuc canh sat pccc', 'cuc canh sat phong chay chua chay'],
      ['pc07', 'phong canh sat pccc', 'phong canh sat phong chay chua chay'],
      ['tt36', 'thong tu 36', 'thong tu so 36', '36 2025 tt bca'],
      ['tt37', 'thong tu 37', 'thong tu so 37', '37 2025 tt bca'],
      ['cv1974', 'cong van 1974', 'cong van so 1974', '1974 c07 p5'],
      ['scba', 'mat na phong doc', 'mat na phong doc cach ly', 'binh tho'],
      ['cpr', 'ho hap nhan tao', 'ep tim thoi ngat', 'ngung ho hap tuan hoan'],
      ['scc', 'so cap cuu'],
      ['tngt', 'tai nan giao thong'],
      ['bqbd', 'bao quan bao duong'],
      ['chcc', 'chi huy chua chay'],
      ['chcnch', 'chi huy cuu nan cuu ho'],
      ['lpg', 'khi dau mo hoa long', 'khi hoa long'],
      ['ctcc', 'cong tac chua chay'],
      ['tdt', 'tieu doi truong'],
      ['pt', 'phuong tien'],
      ['hl', 'huan luyen'],
      ['lx', 'lai xe'],
      ['cs', 'chien si', 'chien sy']
    ],

    hasWholePhrase(paddedHaystack, phrase) {
      if (!phrase) return false;
      if (paddedHaystack.includes(' ' + phrase + ' ')) return true;
      // Allow substring match for longer specific words/model codes (>= 4 chars, single token)
      if (!phrase.includes(' ') && phrase.length >= 4) {
        return paddedHaystack.includes(phrase);
      }
      return false;
    },

    /**
     * Deep Vietnamese PCCC/CNCH Query Analyzer (V9):
     * - Parses explicit legal citations (Thông tư 36/37, Điều M, Khoản/Mục N, Điểm x, Phụ lục, Mẫu số, Bài)
     * - Parses tactical formation roles (số 1..6, 1A/2A, chiến sĩ số N, tổ trưởng, tiểu đội trưởng, lái xe, trinh sát)
     * - Preserves PCCC hose/nozzle specifiers (lăng A, lăng B, vòi A, vòi B, 1 lăng A, 2 lăng B)
     * - Expands domain acronyms & synonyms (CBCS <-> cán bộ, chiến sĩ; SCBA <-> mặt nạ phòng độc...)
     */
    analyzeQuery(rawQuery) {
      const qSearch = this.normSearch(rawQuery);
      if (!qSearch) {
        return {
          rawQuery: '', qSearch: '', explicitDoc: null, explicitArticle: null,
          explicitClause: null, explicitPoint: null, explicitAnnex: null,
          explicitForm: null, explicitLesson: null, explicitRole: null,
          formationScope: null, intentType: null, conceptGroups: [],
          bonusPhrases: [], highlightTerms: []
        };
      }

      let explicitDoc = null;
      if (/\b(tt\s*36|thong tu\s*(so\s*)?36|36\s*2025)\b/.test(qSearch)) explicitDoc = 'tt36';
      else if (/\b(tt\s*37|thong tu\s*(so\s*)?37|37\s*2025)\b/.test(qSearch)) explicitDoc = 'tt37';
      else if (/\b(cv\s*1974|cong van\s*(so\s*)?1974|1974)\b/.test(qSearch)) explicitDoc = 'cv1974';

      const mArt = qSearch.match(/\bdieu\s+(\d{1,2})\b/);
      const explicitArticle = mArt ? parseInt(mArt[1], 10) : null;

      const mClause = qSearch.match(/\b(?:muc|khoan)\s+(\d{1,2})\b/);
      const explicitClause = mClause ? parseInt(mClause[1], 10) : null;

      const mPoint = qSearch.match(/\bdiem\s+([a-z])\b/);
      const explicitPoint = mPoint ? mPoint[1] : null;

      const mAnnex = qSearch.match(/\bphu luc\s+([ivx]+|\d{1,2})\b/);
      const explicitAnnex = mAnnex ? mAnnex[1] : null;

      const mForm = qSearch.match(/\bmau\s*(?:so\s*)?(\d{1,2})\b/);
      const explicitForm = mForm ? parseInt(mForm[1], 10) : null;

      const mLesson = qSearch.match(/\bbai\s+(\d{1,2})\b/);
      const explicitLesson = mLesson ? parseInt(mLesson[1], 10) : null;

      // Detect formation scope (CC vs CNCH vs general formation)
      const hasCnchCue = /\b(cnch|cuu nan|cuu ho|cat thuy luc|banh tach|tui nang|dem cuu nguoi|cau day nghieng|cmc|cang cuu|sat lo|tai nan giao thong|tngt|duoi sau|tren cao)\b/.test(qSearch);
      const hasCcCue = /\b(chua chay|lang a|lang b|lang gia|ru lo|rulo|voi cuon|voi gap|ong hut|phun bot|foam|ezecto|bom dong|tiep nuoc|hut khoi|len cao|xe thang|gio thang|mui lang|hong cho)\b/.test(qSearch);
      const hasFormationWord = /\bdoi hinh\b/.test(qSearch);
      let formationScope = null;
      if (hasCnchCue && !hasCcCue) formationScope = 'cnch';
      else if (hasCcCue && !hasCnchCue) formationScope = 'cc';
      else if (hasFormationWord) formationScope = 'any';

      // Detect tactical role (Chiến sĩ số 1..6 / 1A / 2A, Tổ trưởng, Tiểu đội trưởng, Lái xe, Trinh sát viên)
      let explicitRole = null;
      let roleStripRe = null;
      const mExplicitSoldier = qSearch.match(/\b(?:chien\s*s[iy]|cs|nguoi|vi\s*tri)\s*(?:so\s*)?([1-6][ab]?)\b/);
      if (mExplicitSoldier) {
        const num = mExplicitSoldier[1].toLowerCase();
        explicitRole = {
          type: 'soldier',
          num,
          label: `Chiến sĩ số ${num.toUpperCase()}`,
          shortLabel: `Số ${num.toUpperCase()}`,
          variants: [`chien si so ${num}`, `chien sy so ${num}`, `so ${num}`]
        };
        roleStripRe = new RegExp(`\\b(?:chien\\s*s[iy]|cs|nguoi|vi\\s*tri)\\s*(?:so\\s*)?${num}\\b`, 'i');
      } else {
        // Natural shorthand "số 1", "số 2", "số 1A"... excluding non-role numbers (nút số 8, mẫu số 1, bể số 2, thông tư số 36...)
        const nonRolePrev = new Set([
          'nut', 'buoc', 'thong', 'tu', 'mau', 'cong', 'van', 'nghi', 'dinh', 'he', 'ap', 'suat',
          'be', 'tang', 'xe', 'bai', 'muc', 'khoan', 'dieu', 'phu', 'luc', 'phuong', 'an', 'cach',
          'noi', 'bang', 'hinh', 'do', 'loai', 'cap', 'nhom', 'cuon', 'binh', 'may', 'bom', 'lang',
          'voi', 'dau', 'bo', 'tram', 'diem', 'phut', 'giay', 'gio', 'chua', 'chay'
        ]);
        const wordsArr = qSearch.split(/\s+/);
        for (let wi = 0; wi < wordsArr.length - 1; wi++) {
          if (wordsArr[wi] === 'so' && /^[1-6][ab]?$/.test(wordsArr[wi + 1])) {
            const prevW = wi > 0 ? wordsArr[wi - 1] : '';
            const prev2W = wi > 1 ? wordsArr[wi - 2] : '';
            if (nonRolePrev.has(prevW) || (prev2W === 'cach' && prevW === 'noi') || (prev2W === 'phuong' && prevW === 'an') || (prev2W === 'to' && prevW === 'chua')) {
              continue;
            }
            const num = wordsArr[wi + 1].toLowerCase();
            explicitRole = {
              type: 'soldier',
              num,
              label: `Chiến sĩ số ${num.toUpperCase()}`,
              shortLabel: `Số ${num.toUpperCase()}`,
              variants: [`chien si so ${num}`, `chien sy so ${num}`, `so ${num}`]
            };
            roleStripRe = new RegExp(`\\bso\\s+${num}\\b`, 'i');
            break;
          }
        }
      }

      if (!explicitRole && (hasFormationWord || hasCcCue || hasCnchCue || /\b(nhiem vu|cong viec|lam gi|dong tac)\b/.test(qSearch))) {
        if (/\b(to truong|tieu doi truong)\b/.test(qSearch)) {
          explicitRole = {
            type: 'commander',
            num: null,
            label: 'Tổ trưởng / Tiểu đội trưởng',
            shortLabel: 'Tổ trưởng',
            variants: ['to truong', 'tieu doi truong', 'chi huy']
          };
          roleStripRe = /\b(to truong|tieu doi truong)\b/i;
        } else if (/\blai xe(?:\s+(?:thang|chua chay))?\b/.test(qSearch)) {
          const subKind = /\blai xe thang\b/.test(qSearch) ? 'thang' : (/\blai xe chua chay\b/.test(qSearch) ? 'cc' : null);
          explicitRole = {
            type: 'driver',
            num: subKind,
            label: subKind === 'thang' ? 'Lái xe thang' : (subKind === 'cc' ? 'Lái xe chữa cháy' : 'Lái xe'),
            shortLabel: 'Lái xe',
            variants: ['lai xe', 'chien si lai xe', 'lai xe thang', 'lai xe chua chay']
          };
          roleStripRe = /\b(?:chien\s*s[iy]\s*)?lai xe(?:\s+(?:thang|chua chay))?\b/i;
        } else if (/\btrinh sat vien\b/.test(qSearch)) {
          explicitRole = {
            type: 'scout',
            num: null,
            label: 'Trinh sát viên',
            shortLabel: 'Trinh sát',
            variants: ['trinh sat vien', 'trinh sat']
          };
          roleStripRe = /\btrinh sat vien\b/i;
        }
      }

      let intentType = null;
      if (explicitRole) intentType = 'role';
      else if (/\bkhau lenh\b/.test(qSearch)) intentType = 'command';
      else if (/\b(yeu cau an toan|an toan|chu y|luu y)\b/.test(qSearch)) intentType = 'safety';
      else if (/\b(thong so|ky thuat|cong suat|ap suat|luu luong)\b/.test(qSearch)) intentType = 'spec';

      // Strip explicit legal citation wrappers & detected role phrases so remaining topic concepts nail the EXACT formation/document!
      let topicText = qSearch
        .replace(/\b(tt\s*3[67]|thong tu\s*(so\s*)?3[67](\s*2025(\s*tt\s*bca)?)?)\b/g, ' ')
        .replace(/\b(cv\s*1974|cong van\s*(so\s*)?1974(\s*c07\s*p5)?)\b/g, ' ')
        .replace(/\bdieu\s+\d{1,2}\b/g, ' ')
        .replace(/\b(?:muc|khoan)\s+\d{1,2}\b/g, ' ')
        .replace(/\bdiem\s+[a-z]\b/g, ' ');

      if (explicitRole && roleStripRe) {
        topicText = topicText
          .replace(roleStripRe, ' ')
          .replace(/\b(nhiem vu|cong viec|dam nhiem|thuc hien|lam gi|cua|trong|nao|bat ky|tim|xem|hoi)\b/g, ' ');
      }
      topicText = topicText.replace(/\s+/g, ' ').trim();

      const conceptGroups = [];
      const seenGroups = new Set();
      const bonusPhrases = [];
      let padded = ' ' + topicText + ' ';

      // 0. Preserve PCCC nozzle/hose letter specifiers (1 lăng A, 2 lăng B, lăng A, lăng B, vòi A, vòi B) as high-precision concept groups!
      const pcccSpecPatterns = [
        ['1 lang a', ['1 lang a', 'mot lang a']],
        ['2 lang a', ['2 lang a', 'hai lang a']],
        ['1 lang b', ['1 lang b', 'mot lang b']],
        ['2 lang b', ['2 lang b', 'hai lang b']],
        ['lang a', ['lang a']],
        ['lang b', ['lang b']],
        ['voi a', ['voi a']],
        ['voi b', ['voi b']],
        ['2 mui lang', ['2 mui lang', 'hai mui lang']],
        ['4 mui lang', ['4 mui lang', 'bon mui lang']]
      ];
      pcccSpecPatterns.forEach(([key, variants]) => {
        if (padded.includes(' ' + key + ' ')) {
          conceptGroups.push({ variants, weight: 2.6, isSynonym: true });
          bonusPhrases.push(key);
          padded = padded.replace(new RegExp(' ' + key + ' ', 'g'), ' ');
        }
      });

      // 1. Expand PCCC/CAND synonyms & acronyms (longest variant first)
      this.SYNONYM_GROUPS.forEach((grp, gIdx) => {
        const sortedVariants = [...grp].sort((a, b) => b.length - a.length);
        for (let i = 0; i < sortedVariants.length; i++) {
          const v = sortedVariants[i];
          if (padded.includes(' ' + v + ' ')) {
            if (!seenGroups.has(gIdx)) {
              seenGroups.add(gIdx);
              conceptGroups.push({
                variants: grp,
                weight: v.includes(' ') || grp.some(x => x.includes(' ')) ? 2.2 : 1.5,
                isSynonym: true
              });
            }
            padded = padded.replace(new RegExp(' ' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' ', 'g'), ' ');
            break;
          }
        }
      });

      // 2. Remaining core words (excluding stop-words) + adjacent Vietnamese bigrams
      const remWords = padded.trim().split(/\s+/).filter(Boolean);
      const coreWords = remWords.filter(w => (w.length >= 2 || /^\d+$/.test(w)) && !this.STOP_WORDS.has(w));
      const finalWords = coreWords.length ? coreWords : remWords.filter(w => w.length >= 2);

      for (let i = 0; i < finalWords.length - 1; i++) {
        const bg = finalWords[i] + ' ' + finalWords[i + 1];
        if ((' ' + topicText + ' ').includes(' ' + bg + ' ')) {
          bonusPhrases.push(bg);
        }
      }
      if (finalWords.length >= 3) {
        const tri = finalWords.slice(0, 3).join(' ');
        if ((' ' + topicText + ' ').includes(' ' + tri + ' ')) bonusPhrases.push(tri);
      }

      const addedToks = new Set();
      finalWords.forEach(w => {
        if (!addedToks.has(w)) {
          addedToks.add(w);
          conceptGroups.push({ variants: [w], weight: 1.0, isSynonym: false });
        }
      });

      // 3. Collect highlight terms (role variants + bonus phrases + synonym variants + core words, longest first)
      const hlSet = new Set();
      if (explicitRole) explicitRole.variants.forEach(v => hlSet.add(v));
      bonusPhrases.forEach(p => hlSet.add(p));
      conceptGroups.forEach(g => g.variants.forEach(v => { if (v.length >= 2) hlSet.add(v); }));
      if (explicitArticle) hlSet.add('dieu ' + explicitArticle);
      const highlightTerms = Array.from(hlSet).sort((a, b) => b.length - a.length);

      return {
        rawQuery,
        qSearch,
        topicText,
        explicitDoc,
        explicitArticle,
        explicitClause,
        explicitPoint,
        explicitAnnex,
        explicitForm,
        explicitLesson,
        explicitRole,
        formationScope,
        intentType,
        conceptGroups,
        bonusPhrases,
        highlightTerms
      };
    },

    stripHtml(html) {
      if (!html) return '';
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
    },

    /**
     * Highlights matched tokens AND expanded synonyms safely (accent- & punctuation-tolerant)
     * e.g. query "trách nhiệm của CBCS" highlights BOTH "Trách nhiệm" AND "cán bộ, chiến sĩ"!
     */
    highlightText(text, rawQuery) {
      const orig = String(text || '');
      const safe = this.escapeHtml(orig);
      if (!orig || !rawQuery) return safe;

      const analysis = typeof rawQuery === 'object' ? rawQuery : this.analyzeQuery(rawQuery);
      const terms = analysis.highlightTerms && analysis.highlightTerms.length
        ? analysis.highlightTerms
        : this.normSearch(rawQuery).split(' ').filter(t => t.length >= 2 && !this.STOP_WORDS.has(t));
      if (!terms.length) return safe;

      // Build punctuation-collapsed search string with exact original start/end character index map
      const normChars = [];
      const origStartMap = [];
      const origEndMap = [];
      let prevWasSpace = true;

      for (let i = 0; i < orig.length; i++) {
        const ch = orig[i].toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (/^[a-z0-9]+$/.test(ch)) {
          for (let k = 0; k < ch.length; k++) {
            normChars.push(ch[k]);
            origStartMap.push(i);
            origEndMap.push(i + 1);
          }
          prevWasSpace = false;
        } else if (!prevWasSpace) {
          normChars.push(' ');
          origStartMap.push(i);
          origEndMap.push(i + 1);
          prevWasSpace = true;
        }
      }
      const normStr = normChars.join('');
      const isWordBoundary = (s, start, end) => {
        const before = start > 0 ? s[start - 1] : ' ';
        const after = end < s.length ? s[end] : ' ';
        return !/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after);
      };

      const ranges = [];
      terms.forEach(tok => {
        let pos = 0;
        let guard = 0;
        while ((pos = normStr.indexOf(tok, pos)) !== -1 && guard < 12) {
          const requireBoundary = tok.length <= 3 || tok.includes(' ');
          if (requireBoundary && !isWordBoundary(normStr, pos, pos + tok.length)) {
            pos += 1;
            continue;
          }
          const startOrig = origStartMap[pos];
          const endOrig = origEndMap[Math.min(pos + tok.length - 1, origEndMap.length - 1)];
          ranges.push([startOrig, endOrig]);
          pos += tok.length;
          guard++;
        }
      });

      if (!ranges.length) return safe;
      ranges.sort((a, b) => a[0] - b[0]);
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
     * Find best matching snippet from paragraphs using semantic concept scoring
     */
    findBestSnippet(paragraphs, fallbackSummary, analysisOrTokens, preferredIdx = -1) {
      if (paragraphs && paragraphs.length) {
        if (preferredIdx >= 0 && preferredIdx < paragraphs.length && paragraphs[preferredIdx]) {
          const p = paragraphs[preferredIdx];
          return p.length > 230 ? p.slice(0, 230) + '...' : p;
        }
        const analysis = (analysisOrTokens && analysisOrTokens.conceptGroups)
          ? analysisOrTokens
          : this.analyzeQuery(Array.isArray(analysisOrTokens) ? analysisOrTokens.join(' ') : String(analysisOrTokens || ''));
        let bestP = null;
        let bestScore = 0;
        for (let i = 0; i < paragraphs.length; i++) {
          const p = paragraphs[i];
          if (!p || p.length < 12) continue;
          const pSearch = this.normSearch(p);
          const sc = Store.scoreParagraph(p, pSearch, analysis).score;
          if (sc > bestScore) {
            bestScore = sc;
            bestP = p;
          }
        }
        if (bestP) {
          return bestP.length > 230 ? bestP.slice(0, 230) + '...' : bestP;
        }
      }
      const s = fallbackSummary || (paragraphs && paragraphs[0]) || '';
      return s.length > 230 ? s.slice(0, 230) + '...' : s;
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
    _searchIndexBuilt: false,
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
      // Refresh database pointer in case data.js loaded dynamically after retry
      this.database = Array.isArray(window.PCCC_DATABASE) ? window.PCCC_DATABASE : [];
      this.catMap.clear();
      this.itemMap.clear();
      this.subItemMap.clear();
      this.searchIndex = [];
      this._searchIndexBuilt = false;
      this.flatNav = [];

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

      // ULTRA-FAST STARTUP (<15ms on iPhone): only populate lightweight maps & nav here!
      // Full normalized search index is built lazily on first search/AI query so mobile never lags or OOMs on startup!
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

          (item.subItems || []).forEach((sub) => {
            this.subItemMap.set(sub.id, { ...sub, itemId: item.id, catId: cat.id });
            (sub.images || []).forEach(im => uniqueImgs.add(im));
            this.flatNav.push({ catId: cat.id, itemId: item.id, subId: sub.id, title: sub.title });
          });
        });
      });

      this.totalPhotos = uniqueImgs.size;
    },

    /**
     * Lazy Search Index Builder: runs once on first search/AI query (zero startup CPU/RAM cost on iOS!)
     * Per-paragraph normalized arrays (parasSearch) are cached lazily only for matched candidate documents.
     */
    ensureSearchIndex() {
      if (this._searchIndexBuilt && this.searchIndex.length) return;
      this.searchIndex = [];
      const stripTagsFast = (s) => (s ? String(s).replace(/<[^>]+>/g, ' ') : '');

      this.database.forEach((cat) => {
        (cat.items || []).forEach((item) => {
          const hasSubs = item.subItems && item.subItems.length > 0;
          const bodyText = [
            ...(item.paragraphs || []),
            ...(item.steps || []).map(s => (s.stepTitle || '') + ' ' + stripTagsFast(s.stepContent))
          ].join(' ');

          this.searchIndex.push({
            catId: cat.id,
            itemId: item.id,
            subId: null,
            hasSubs,
            catTitle: cat.title,
            title: item.title,
            groupName: item.groupName || '',
            summary: item.summary || '',
            sourceDoc: item.sourceDoc || '',
            sourceFile: item.sourceFile || '',
            pageRange: item.pageRange || '',
            citation: item.citation || '',
            paragraphs: item.paragraphs || [],
            parasSearch: null,
            steps: item.steps || [],
            ownTitleSearch: ' ' + Utils.normSearch(item.title) + ' ',
            titleSearch: ' ' + Utils.normSearch(item.title) + ' ',
            summarySearch: ' ' + Utils.normSearch(item.summary || '') + ' ',
            metaSearch: ' ' + Utils.normSearch([cat.title, item.groupName, item.sourceDoc, item.sourceFile].join(' ')) + ' ',
            bodySearch: ' ' + Utils.normSearch(bodyText) + ' '
          });

          (item.subItems || []).forEach((sub) => {
            const subBodyText = [
              ...(sub.paragraphs || []),
              ...(sub.steps || []).map(s => (s.stepTitle || '') + ' ' + stripTagsFast(s.stepContent))
            ].join(' ');

            this.searchIndex.push({
              catId: cat.id,
              itemId: item.id,
              subId: sub.id,
              hasSubs: false,
              catTitle: cat.title,
              parentTitle: item.title,
              title: `${sub.title}`,
              groupName: item.groupName || '',
              summary: sub.summary || item.summary || '',
              sourceDoc: sub.sourceDoc || item.sourceDoc || '',
              sourceFile: sub.sourceFile || item.sourceFile || '',
              pageRange: sub.pageRange || item.pageRange || '',
              citation: sub.citation || item.citation || '',
              paragraphs: sub.paragraphs || [],
              parasSearch: null,
              steps: sub.steps || [],
              ownTitleSearch: ' ' + Utils.normSearch(sub.title) + ' ',
              titleSearch: ' ' + Utils.normSearch(item.title + ' ' + sub.title) + ' ',
              summarySearch: ' ' + Utils.normSearch(sub.summary || '') + ' ',
              metaSearch: ' ' + Utils.normSearch([cat.title, item.groupName, item.title, sub.sourceDoc || item.sourceDoc, sub.sourceFile || item.sourceFile].join(' ')) + ' ',
              bodySearch: ' ' + Utils.normSearch(subBodyText) + ' '
            });
          });
        });
      });

      this._searchIndexBuilt = true;
    },

    getParasSearch(entry) {
      if (!entry.parasSearch) {
        entry.parasSearch = (entry.paragraphs || []).map(p => Utils.normSearch(p));
      }
      return entry.parasSearch;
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
     * Check if a paragraph starts a tactical formation role assignment
     */
    isRoleHeaderParagraph(pRaw) {
      if (!pRaw) return false;
      return /^\s*[\-\+•\*]?\s*(?:0?\d\s+)?(?:tổ\s*trưởng|tiểu\s*đội\s*trưởng|chiến\s*s[ĩỹ]\s*(?:số\s*)?\d+[a-z]?|chiến\s*s[ĩỹ]\s*lái\s*xe|lái\s*xe(?:\s+(?:thang|chữa\s*cháy))?|trinh\s*sát\s*viên|chỉ\s*huy)\s*(?:\([^\)]+\))?\s*:/i.test(pRaw);
    },

    /**
     * Check if a paragraph defines the duty of the requested tactical role (e.g. "Chiến sĩ số 1:", "02 chiến sĩ số 1 (cầm lăng):", "Lái xe:")
     */
    matchesExplicitRole(pRaw, explicitRole) {
      if (!pRaw || !explicitRole || !this.isRoleHeaderParagraph(pRaw)) return false;
      const headRaw = pRaw.split(':', 1)[0];
      const head = Utils.normSearch(headRaw);
      if (explicitRole.type === 'soldier') {
        const reExact = new RegExp(`\\bchien\\s*s[iy]\\s*(?:so\\s*)?${explicitRole.num}\\b`, 'i');
        return reExact.test(head);
      }
      if (explicitRole.type === 'commander') {
        return /\b(to truong|tieu doi truong|chi huy)\b/.test(head);
      }
      if (explicitRole.type === 'driver') {
        if (explicitRole.num === 'thang') return /\blai xe thang\b/.test(head);
        if (explicitRole.num === 'cc') return /\blai xe chua chay\b/.test(head) || /\blai xe\b/.test(head);
        return /\blai xe\b/.test(head);
      }
      if (explicitRole.type === 'scout') {
        return /\btrinh sat\b/.test(head);
      }
      return false;
    },

    /**
     * Extract COMPLETE role duty block (including multi-paragraph continuations + formation Khẩu lệnh!)
     */
    extractRoleDuty(entry, explicitRole) {
      const paras = entry.paragraphs || [];
      if (!paras.length || !explicitRole) return null;

      let matchIdx = -1;
      for (let i = 0; i < paras.length; i++) {
        if (this.matchesExplicitRole(paras[i], explicitRole)) {
          matchIdx = i;
          break;
        }
      }
      // Fallback: if user searched "số 1" on ladder formation that has "Chiến sĩ số 1A", accept 1A if no exact 1
      if (matchIdx === -1 && explicitRole.type === 'soldier' && /^[1-6]$/.test(explicitRole.num)) {
        for (let i = 0; i < paras.length; i++) {
          if (this.isRoleHeaderParagraph(paras[i])) {
            const head = Utils.normSearch(paras[i].split(':', 1)[0]);
            if (new RegExp(`\\bchien\\s*s[iy]\\s*(?:so\\s*)?${explicitRole.num}[ab]\\b`, 'i').test(head)) {
              matchIdx = i;
              break;
            }
          }
        }
      }
      if (matchIdx === -1) return null;

      const roleLine = paras[matchIdx].trim();
      const colonPos = roleLine.indexOf(':');
      const roleTitle = roleLine.slice(0, colonPos).replace(/^[\-\+•\*\s]+/, '').trim();
      const firstBody = roleLine.slice(colonPos + 1).trim();
      const dutyLines = firstBody ? [firstBody] : [];

      // Collect continuation paragraphs belonging to this same soldier/officer until next role or major heading
      for (let k = matchIdx + 1; k < Math.min(paras.length, matchIdx + 6); k++) {
        const nt = (paras[k] || '').trim();
        if (!nt) continue;
        if (this.isRoleHeaderParagraph(nt)) break;
        if (/^(?:\d+\.|[IVX]+\.|[a-zđ]\)|Tổ\s+(?:chữa\s*cháy|xe)|Chú\s*ý|Lưu\s*ý|Yêu\s*cầu|Kết\s*thúc|Thu\s*hồi|Sơ\s*đồ|Hình\s*\d|Khẩu\s*lệnh)/i.test(nt)) break;
        dutyLines.push(nt);
      }

      // Look upward (up to 16 paragraphs) for Khẩu lệnh of this formation (skipping other role duty lines!)
      let commandLine = '';
      for (let up = matchIdx - 1; up >= Math.max(0, matchIdx - 16); up--) {
        const ut = (paras[up] || '').trim();
        if (this.isRoleHeaderParagraph(ut)) continue;
        if (/^(?:[\-\+•\*\s]*(?:\d+(?:\.\d+)?\.\s*)?khẩu\s*lệnh\s*:)/i.test(ut) || /khẩu\s*lệnh\s*:\s*[“"]/i.test(ut)) {
          commandLine = ut.replace(/^[\-\+•\*\s]+/, '');
          break;
        }
      }

      return { roleTitle, dutyLines, commandLine, paraIdx: matchIdx };
    },

    /**
     * Clause-level paragraph relevance scorer (supports synonyms, compound phrases, tactical roles & explicit citations)
     */
    scoreParagraph(pRaw, pSearch, analysis) {
      if (!pRaw || !pSearch) return { score: 0, matchedGroups: 0, isClauseHeading: false, isExplicitClause: false };
      const trimmed = pRaw.trim();
      const padded = ' ' + pSearch + ' ';
      let score = 0;
      let matchedGroups = 0;
      let isExplicitClause = false;

      // Explicit Khoản / Mục N match (e.g. "mục 4 điều 7 thông tư 37" -> "4. Trách nhiệm của cán bộ, chiến sĩ...")
      if (analysis.explicitClause) {
        const clauseRe = new RegExp('^' + analysis.explicitClause + '\\.\\s+');
        if (clauseRe.test(trimmed)) {
          score += 140;
          isExplicitClause = true;
        }
      }
      if (analysis.explicitPoint) {
        const ptRe = new RegExp('^' + analysis.explicitPoint + '\\)\\s+', 'i');
        if (ptRe.test(trimmed)) score += 60;
      }

      // Match concept groups (any synonym variant satisfies the group!)
      const groups = analysis.conceptGroups || [];
      for (let i = 0; i < groups.length; i++) {
        const grp = groups[i];
        let hit = false;
        for (let v = 0; v < grp.variants.length; v++) {
          if (Utils.hasWholePhrase(padded, grp.variants[v])) {
            hit = true;
            break;
          }
        }
        if (hit) {
          matchedGroups++;
          score += 10 * (grp.weight || 1);
        }
      }

      // Bonus for adjacent compound phrases (e.g. "trach nhiem", "thoi gian", "boi duong")
      let firstPhrasePos = 9999;
      (analysis.bonusPhrases || []).forEach((bp) => {
        const idx = padded.indexOf(' ' + bp + ' ');
        if (idx !== -1) {
          score += 18;
          if (idx < firstPhrasePos) firstPhrasePos = idx;
        }
      });

      const isClauseHeading = /^\d+\.\s+/.test(trimmed) || /^[IVX]+\.\s+/.test(trimmed) || /^\d+\.\d+\.?\s+/.test(trimmed);

      // Massive boost when ONE single paragraph matches ALL concept groups!
      if (groups.length >= 2 && matchedGroups === groups.length) {
        score += 55;
        if (isClauseHeading) score += 32;
        if (isClauseHeading && firstPhrasePos < 35) score += 26;
      } else if (groups.length === 1 && matchedGroups === 1 && isClauseHeading) {
        score += 18;
      } else if (groups.length >= 2 && matchedGroups > 0 && isClauseHeading && matchedGroups >= groups.length - 1) {
        score += 14;
      }

      return { score, matchedGroups, isClauseHeading, isExplicitClause };
    },

    /**
     * Find owning numbered Khoản/Mục label (legal documents in cat_1)
     */
    findOwningClauseLabel(paragraphs, idx, catId) {
      if (catId !== 'cat_1' || !paragraphs || idx < 0 || idx >= paragraphs.length) return '';
      const cur = (paragraphs[idx] || '').trim();
      const mCur = cur.match(/^(\d+)\.\s+/);
      if (mCur) return `Khoản/Mục ${mCur[1]}`;
      for (let j = idx - 1; j >= Math.max(0, idx - 15); j--) {
        const t = (paragraphs[j] || '').trim();
        const m = t.match(/^(\d+)\.\s+/);
        if (m) return `Khoản/Mục ${m[1]}`;
        if (/^[IVX]+\.\s+/.test(t)) break;
      }
      return '';
    },

    /**
     * Count child paragraphs belonging to a numbered Khoản/Mục heading (tie-breaker for core substantive clauses)
     */
    countClauseChildren(paragraphs, headIdx) {
      if (!paragraphs || headIdx < 0 || headIdx >= paragraphs.length) return 0;
      if (!/^\d+\.\s+/.test((paragraphs[headIdx] || '').trim())) return 0;
      let cnt = 0;
      for (let k = headIdx + 1; k < Math.min(paragraphs.length, headIdx + 16); k++) {
        const t = (paragraphs[k] || '').trim();
        if (!t) continue;
        if (/^\d+\.\s+/.test(t) || /^[IVX]+\.\s+/.test(t)) break;
        cnt++;
      }
      return cnt;
    },

    /**
     * Unified Semantic + Clause-Level Scoring Engine used by BOTH Live Search & AI Copilot
     */
    queryIndex(rawQuery, maxResults = 10) {
      this.ensureSearchIndex();
      const analysis = Utils.analyzeQuery(rawQuery);
      if (!analysis.qSearch) return [];

      const groups = analysis.conceptGroups;
      const scored = [];

      this.searchIndex.forEach((entry) => {
        let score = 0;
        const idStr = ((entry.itemId || '') + ' ' + (entry.subId || '')).toLowerCase();

        // 1. Explicit legal/lesson citation matching
        let explicitHit = false;
        if (analysis.explicitDoc === 'tt36') {
          if (idStr.includes('tt36')) { score += 45; explicitHit = true; }
          else if (analysis.explicitArticle) score -= 20;
        } else if (analysis.explicitDoc === 'tt37') {
          if (idStr.includes('tt37')) { score += 45; explicitHit = true; }
          else if (analysis.explicitArticle) score -= 20;
        } else if (analysis.explicitDoc === 'cv1974') {
          if (idStr.includes('cv1974')) { score += 48; explicitHit = true; }
        }

        if (analysis.explicitArticle) {
          const artTarget = `_d${analysis.explicitArticle}`;
          if ((entry.subId && entry.subId.toLowerCase().endsWith(artTarget)) ||
              entry.titleSearch.includes(` dieu ${analysis.explicitArticle} `)) {
            if (!analysis.explicitDoc || idStr.includes(analysis.explicitDoc)) {
              score += 130;
              explicitHit = true;
            }
          }
        }
        if (analysis.explicitForm) {
          if ((entry.subId && entry.subId.toLowerCase() === `tt37_bm${analysis.explicitForm}`) ||
              entry.titleSearch.includes(` mau so ${String(analysis.explicitForm).padStart(2, '0')} `) ||
              entry.titleSearch.includes(` mau so ${analysis.explicitForm} `)) {
            score += 120;
            explicitHit = true;
          }
        }
        if (analysis.explicitAnnex) {
          if (entry.titleSearch.includes(` phu luc ${analysis.explicitAnnex} `)) {
            score += 95;
            explicitHit = true;
          }
        }
        if (analysis.explicitLesson) {
          if (entry.titleSearch.includes(` bai ${analysis.explicitLesson} `)) {
            score += 55;
            explicitHit = true;
          }
        }

        // 2. Document-level phrase & concept group coverage (with full synonym expansion!)
        const ownTitle = entry.ownTitleSearch || entry.titleSearch;
        if (analysis.topicText && analysis.topicText.length >= 6 && ownTitle.includes(' ' + analysis.topicText + ' ')) {
          score += 58;
        }
        if (entry.titleSearch.includes(' ' + analysis.qSearch + ' ')) score += 42;
        else if (entry.summarySearch.includes(' ' + analysis.qSearch + ' ')) score += 20;
        else if (entry.bodySearch.includes(' ' + analysis.qSearch + ' ')) score += 16;

        analysis.bonusPhrases.forEach((bp) => {
          if (ownTitle.includes(' ' + bp + ' ')) score += 26;
          else if (entry.titleSearch.includes(' ' + bp + ' ')) score += 18;
          else if (entry.bodySearch.includes(' ' + bp + ' ')) score += 10;
        });

        let matchedDocGroups = 0;
        let matchedOwnTitleGroups = 0;
        for (let i = 0; i < groups.length; i++) {
          const grp = groups[i];
          let gScore = 0;
          let inOwnTitle = false;
          for (let v = 0; v < grp.variants.length; v++) {
            const variant = grp.variants[v];
            if (Utils.hasWholePhrase(ownTitle, variant)) {
              gScore = Math.max(gScore, 24 * grp.weight);
              inOwnTitle = true;
            } else if (Utils.hasWholePhrase(entry.titleSearch, variant)) {
              gScore = Math.max(gScore, 14 * grp.weight);
            }
            if (Utils.hasWholePhrase(entry.summarySearch, variant)) gScore = Math.max(gScore, 7 * grp.weight);
            if (Utils.hasWholePhrase(entry.metaSearch, variant)) gScore = Math.max(gScore, 4.5 * grp.weight);
            if (Utils.hasWholePhrase(entry.bodySearch, variant)) gScore = Math.max(gScore, 4 * grp.weight);
          }
          if (inOwnTitle) matchedOwnTitleGroups++;
          if (gScore > 0) {
            matchedDocGroups++;
            score += gScore;
          }
        }

        if (groups.length > 0 && matchedOwnTitleGroups === groups.length) {
          score += 28;
        }
        if (groups.length > 1 && matchedDocGroups === groups.length) {
          score += 24;
        }

        // 3. Clause & paragraph-level scoring + Tactical Role Duty matching!
        let bestParaIdx = -1;
        let bestParaScore = 0;
        let hasExplicitClauseMatch = false;
        let matchedRole = null;

        if (analysis.explicitRole) {
          // Formation category scope boosts
          if (analysis.formationScope === 'cc' && entry.catId === 'cat_4') score += 48;
          else if (analysis.formationScope === 'cnch' && entry.catId === 'cat_5') score += 48;
          else if (entry.catId === 'cat_4' || entry.catId === 'cat_5') score += 32;

          matchedRole = this.extractRoleDuty(entry, analysis.explicitRole);
          if (matchedRole) {
            score += 95;
            explicitHit = true;
            bestParaIdx = matchedRole.paraIdx;
            bestParaScore = 95;
            // Strongly prefer leaf formations over parent containers that wrap multiple sub-formations (e.g. dh_cc_06_1 over dh_cc_06)
            if (entry.hasSubs) score -= 55;
            else score += 18;
          } else {
            // If user specifically asked for a role (e.g. "số 1 đội hình..."), penalize docs that don't define that role
            score *= 0.25;
          }
        }

        if ((matchedDocGroups > 0 || explicitHit) && entry.paragraphs && entry.paragraphs.length) {
          const pSearchArr = this.getParasSearch(entry);
          for (let pIdx = 0; pIdx < pSearchArr.length; pIdx++) {
            const pr = this.scoreParagraph(entry.paragraphs[pIdx], pSearchArr[pIdx], analysis);
            if (pr.score > bestParaScore) {
              bestParaScore = pr.score;
              if (!matchedRole) bestParaIdx = pIdx;
              hasExplicitClauseMatch = pr.isExplicitClause;
            }
          }
          // Only award explicit-clause paragraph bonus if the document itself matches the requested doc/article
          if (analysis.explicitClause && hasExplicitClauseMatch && (analysis.explicitArticle || analysis.explicitDoc) && !explicitHit) {
            bestParaScore = Math.max(0, bestParaScore - 140);
          }
          // Clause-richness tie-breaker: major substantive clauses (e.g. Điều 7 Khoản 4 with a..đ + 90s/180s) win ties cleanly
          if (bestParaIdx >= 0 && bestParaScore >= 60 && !matchedRole) {
            bestParaScore += Math.min(this.countClauseChildren(entry.paragraphs, bestParaIdx), 8) * 1.5;
          }
          if (!matchedRole) score += bestParaScore;
        }

        // 4. Special tactical intent boosts
        if ((analysis.qSearch.includes('11 dong tac') || analysis.qSearch.includes('the luc 11')) && idStr.includes('tl_16')) score += 28;
        if ((analysis.qSearch.includes('cong thuc') || analysis.qSearch.includes('boi duong')) && idStr.includes('tt37_d35')) score += 25;
        if (analysis.intentType === 'command' && (entry.catId === 'cat_4' || entry.catId === 'cat_5')) score += 14;
        if (analysis.intentType === 'spec' && entry.catId === 'cat_8') score += 14;

        // Strongly prefer leaf documents (actual Điều / Bài / Phương tiện / Đội hình) over parent folder wrappers
        if (entry.subId) score += 6;
        else if (entry.hasSubs) score -= 12;

        if (score > 0 && (matchedDocGroups > 0 || explicitHit)) {
          const clauseLabel = matchedRole
            ? matchedRole.roleTitle
            : (bestParaIdx >= 0 ? this.findOwningClauseLabel(entry.paragraphs, bestParaIdx, entry.catId) : '');
          scored.push({ entry, score, bestParaIdx, bestParaScore, clauseLabel, matchedRole });
        }
      });

      scored.sort((a, b) => b.score - a.score);

      const seen = new Set();
      const results = [];
      for (let i = 0; i < scored.length; i++) {
        const s = scored[i];
        const e = s.entry;
        const uniq = `${e.catId}|${e.itemId}|${e.subId || ''}`;
        if (!seen.has(uniq)) {
          seen.add(uniq);
          results.push({
            ...e,
            _score: s.score,
            _bestParaIdx: s.bestParaIdx,
            _bestParaScore: s.bestParaScore,
            _matchedClauseLabel: s.clauseLabel,
            _matchedRole: s.matchedRole || null,
            _analysis: analysis
          });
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
      window.scrollTo(0, 0);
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
                  <span style="display:flex;align-items:center;gap:5px;overflow:hidden;min-width:0;">
                    <i class="fa-solid fa-folder" style="color:var(--accent-amber);flex-shrink:0;"></i>
                    <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${Utils.escapeHtml(grpName)}</span>
                  </span>
                  <span style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
                    <span class="cat-badge-count">${groupItems.length}</span>
                    <i class="fa-solid fa-chevron-right group-arrow"></i>
                  </span>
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
                  <span style="display:flex;align-items:center;gap:5px;overflow:hidden;flex:1;min-width:0;">
                    <i class="${isBookmarked ? 'fa-solid fa-star' : (hasSubItems ? (isSubOpen ? 'fa-solid fa-folder-open' : 'fa-solid fa-folder') : 'fa-regular fa-file-lines')} item-icon" style="${isBookmarked ? 'color:#fbbf24;' : ''}"></i>
                    <span class="item-title-text">${Utils.escapeHtml(item.title)}</span>
                  </span>
                  ${hasSubItems ? `<span style="display:flex;align-items:center;gap:4px;flex-shrink:0;"><span class="item-subcount">${item.subItems.length}</span><i class="fa-solid fa-chevron-right item-twisty"></i></span>` : ''}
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
                <img src="assets/icons/pc07-daklak-logo.png?v=29" alt="Phòng Cảnh sát PCCC và CNCH - Công an tỉnh Đắk Lắk" class="dashboard-hero-emblem">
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
            D.queryInput.blur();
            this.runSynthesis();
          }
        });
        // Prevent iOS Safari/PWA from leaving fixed modal shifted upward after soft keyboard closes
        D.queryInput.addEventListener('blur', () => {
          setTimeout(() => { window.scrollTo(0, 0); }, 60);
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
      window.scrollTo(0, 0);
      D.modal.classList.add('active');
      if (D.queryInput) {
        if (prefill && prefill.trim()) {
          D.queryInput.value = prefill.trim();
          this.runSynthesis(prefill.trim());
        } else if (!D.queryInput.value.trim()) {
          this.showWelcome();
        }
        // Only auto-focus on desktop so mobile keyboard doesn't obscure results right when opening AI modal
        if (window.innerWidth > 768) {
          setTimeout(() => D.queryInput.focus(), 80);
        }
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
      if (D.queryInput && window.innerWidth <= 768) D.queryInput.blur();
      window.scrollTo(0, 0);
      if (!q) { this.showWelcome(); return; }
      if (D.welcomeState) D.welcomeState.style.display = 'none';
      if (D.answerCard) D.answerCard.style.display = 'none';
      if (D.loadingState) D.loadingState.style.display = 'flex';
      setTimeout(() => this.executeSynthesis(q), 140);
    },

    /**
     * Extract COMPLETE clause/section blocks around top matching paragraphs:
     * - When a Khoản/Mục heading (e.g. "4. Trách nhiệm của cán bộ, chiến sĩ...") matches,
     *   automatically includes ALL child points a), b), c), d), đ) until the next numbered Khoản!
     * - When a child point matches, walks upward to include its parent Khoản heading for full context.
     */
    extractRelevantBlocks(match, analysis) {
      // 1. Tactical Role Duty Mode: if user asked for a specific role (e.g. "số 1 đội hình 1 lăng A phát triển lăng B"),
      //    return Khẩu lệnh + COMPLETE role duty block (+ continuation lines) cleanly!
      if (analysis.explicitRole) {
        const roleInfo = match._matchedRole || Store.extractRoleDuty(match, analysis.explicitRole);
        if (roleInfo) {
          const outParas = [];
          if (roleInfo.commandLine) outParas.push(roleInfo.commandLine);
          outParas.push(`${roleInfo.roleTitle}: ${roleInfo.dutyLines.join(' ')}`);
          return { paragraphs: outParas, clauseLabel: roleInfo.roleTitle, roleInfo };
        }
      }

      const paras = match.paragraphs || [];
      const parasSearch = match.parasSearch || paras.map(p => Utils.normSearch(p));
      if (!paras.length) return { paragraphs: match.summary ? [match.summary] : [], clauseLabel: '', roleInfo: null };

      const scored = [];
      for (let idx = 0; idx < paras.length; idx++) {
        const p = paras[idx];
        if (!p || p.trim().length < 5) continue;
        const res = Store.scoreParagraph(p, parasSearch[idx], analysis);
        scored.push({ idx, p, score: res.score, isClauseHeading: res.isClauseHeading, isExplicitClause: res.isExplicitClause });
      }
      scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));

      const chosenIdxSet = new Set();
      const maxParas = 18;
      const isTopClauseStart = (txt) => /^\d+\.\s+/.test(txt.trim()) || /^[IVX]+\.\s+/.test(txt.trim());

      const addClauseBlockFromHeading = (headIdx, limit) => {
        chosenIdxSet.add(headIdx);
        for (let k = headIdx + 1; k < paras.length && chosenIdxSet.size < limit; k++) {
          const nextTxt = (paras[k] || '').trim();
          if (!nextTxt) continue;
          if (isTopClauseStart(nextTxt)) break;
          chosenIdxSet.add(k);
        }
      };

      // Pick top anchors (up to 5 distinct clause blocks)
      const anchors = scored.filter(s => s.score > 0).slice(0, 5);
      let primaryClauseLabel = match._matchedClauseLabel || '';

      if (anchors.length) {
        const top = anchors[0];
        if (top.isExplicitClause || /^\d+\.\s+/.test(top.p.trim())) {
          // Top match is a numbered Khoản/Mục heading -> extract the ENTIRE clause block (a, b, c, d, đ...)!
          if (match.catId === 'cat_1') {
            const mNum = top.p.trim().match(/^(\d+)\.\s+/);
            if (mNum) primaryClauseLabel = `Khoản/Mục ${mNum[1]}`;
          }
          addClauseBlockFromHeading(top.idx, maxParas);
        } else {
          // Walk upward to include owning Khoản/Mục heading (and immediate parent point a), b)...) for complete legal context
          let foundParentPoint = false;
          for (let up = top.idx - 1; up >= Math.max(0, top.idx - 14); up--) {
            const upTxt = (paras[up] || '').trim();
            if (!foundParentPoint && /^[a-zđ]\)\s+/i.test(upTxt)) {
              chosenIdxSet.add(up);
              foundParentPoint = true;
            }
            if (/^\d+\.\s+/.test(upTxt)) {
              chosenIdxSet.add(up);
              if (match.catId === 'cat_1' && !primaryClauseLabel) {
                const mNum = upTxt.match(/^(\d+)\.\s+/);
                if (mNum) primaryClauseLabel = `Khoản/Mục ${mNum[1]}`;
              }
              break;
            }
            if (/^[IVX]+\.\s+/.test(upTxt)) break;
          }
          chosenIdxSet.add(top.idx);
          // Include immediate continuation/sub-bullet lines right after the anchor
          for (let k = top.idx + 1; k < Math.min(paras.length, top.idx + 5) && chosenIdxSet.size < maxParas; k++) {
            const nt = (paras[k] || '').trim();
            if (isTopClauseStart(nt) || /^[a-zđ]\)\s+/i.test(nt)) break;
            if (/^[\-\+•]\s+/.test(nt) || nt.length > 20) chosenIdxSet.add(k);
          }
        }

        // Also include secondary high-scoring anchors (unless we already filled an explicit single-clause request)
        if (!analysis.explicitClause) {
          for (let a = 1; a < anchors.length && chosenIdxSet.size < maxParas; a++) {
            const anc = anchors[a];
            if (chosenIdxSet.has(anc.idx)) continue;
            if (anc.score < Math.max(18, top.score * 0.45)) continue;
            if (/^\d+\.\s+/.test(anc.p.trim()) && chosenIdxSet.size <= 14) {
              addClauseBlockFromHeading(anc.idx, maxParas);
            } else {
              chosenIdxSet.add(anc.idx);
            }
          }
        }
      } else {
        // Fallback: first 3 meaningful paragraphs
        for (let i = 0; i < paras.length && chosenIdxSet.size < 3; i++) {
          if (paras[i] && paras[i].trim().length > 15) chosenIdxSet.add(i);
        }
      }

      const ordered = Array.from(chosenIdxSet).sort((a, b) => a - b).map(i => paras[i]);
      if (!ordered.length && match.summary) ordered.push(match.summary);
      return { paragraphs: ordered, clauseLabel: primaryClauseLabel, roleInfo: null };
    },

    executeSynthesis(query) {
      const D = this.DOM;
      const analysis = Utils.analyzeQuery(query);
      const maxPull = analysis.explicitRole ? 8 : 6;
      const topMatches = Store.queryIndex(query, maxPull);
      this.currentTopicName = query;
      if (D.topicTitle) D.topicTitle.textContent = `Kết quả tra cứu: "${query}"`;

      if (!topMatches.length) {
        if (D.answerBody) {
          D.answerBody.innerHTML = `
            <div class="ai-key-box">
              <strong><i class="fa-solid fa-circle-info"></i> Không tìm thấy tài liệu trùng khớp trực tiếp cho "${Utils.escapeHtml(query)}"</strong>
              <p style="margin-top:6px;">Thử rút gọn từ khóa hoặc hỏi theo vị trí/điều khoản (ví dụ: <em>Số 1 đội hình 1 lăng A phát triển lăng B</em>, <em>Lái xe đội hình truyền tiếp nước</em>, <em>Trách nhiệm của CBCS</em>, <em>Mục 4 Điều 7 Thông tư 37</em>...).</p>
            </div>`;
        }
        if (D.sourcesGrid) D.sourcesGrid.innerHTML = '';
        this.currentSynthesisText = `Không tìm thấy tài liệu trùng khớp cho: ${query}`;
        if (D.loadingState) D.loadingState.style.display = 'none';
        if (D.answerCard) D.answerCard.style.display = 'flex';
        return;
      }

      // Extract complete clause / tactical-role blocks per matched document
      const docExtracts = topMatches.map((m) => {
        const ex = this.extractRelevantBlocks(m, analysis);
        return { match: m, paragraphs: ex.paragraphs, clauseLabel: ex.clauseLabel, roleInfo: ex.roleInfo || null };
      });

      const roleExtracts = analysis.explicitRole ? docExtracts.filter(ex => ex.roleInfo) : [];

      // Collect procedural steps from matched entries
      const allSteps = [];
      if (!roleExtracts.length) {
        topMatches.slice(0, 3).forEach(m => {
          (m.steps || []).forEach(st => {
            if (st.stepTitle || st.stepContent) {
              allSteps.push({ source: m.title, page: m.pageRange, title: st.stepTitle, content: Utils.stripHtml(st.stepContent) });
            }
          });
        });
      }

      // Build rich synthesis HTML (with Tactical Role Spotlight when querying a role in a formation!)
      let roleSpotlightHtml = '';
      if (roleExtracts.length) {
        roleSpotlightHtml = `
          <div class="ai-role-spotlight">
            <div class="ai-role-spotlight-header">
              <i class="fa-solid fa-user-shield"></i>
              <span>NHIỆM VỤ VỊ TRÍ: ${Utils.escapeHtml(analysis.explicitRole.label.toUpperCase())} (${roleExtracts.length} ĐỘI HÌNH PHÙ HỢP)</span>
            </div>
            ${roleExtracts.map((ex, idx) => {
              const m = ex.match;
              const ri = ex.roleInfo;
              const parentPrefix = m.parentTitle && !m.title.toLowerCase().includes(m.parentTitle.toLowerCase().slice(0, 12))
                ? `${m.parentTitle} — ` : '';
              return `
                <div class="ai-role-card" data-ai-cat="${m.catId}" data-ai-item="${m.itemId}" data-ai-sub="${m.subId || ''}" title="Nhấn để mở trọn bộ đội hình và sơ đồ triển khai">
                  <div class="ai-role-card-top">
                    <span class="ai-role-badge"><i class="fa-solid fa-helmet-safety"></i> ${Utils.escapeHtml(ri.roleTitle)}</span>
                    <span class="ai-source-page-badge"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(m.sourceFile)} • ${Utils.escapeHtml(m.pageRange || 'Toàn văn')}</span>
                  </div>
                  <div class="ai-role-formation">[${idx + 1}] ${Utils.escapeHtml(parentPrefix + m.title)}</div>
                  ${ri.commandLine ? `<div class="ai-role-cmd"><i class="fa-solid fa-bullhorn"></i> ${Utils.escapeHtml(ri.commandLine)}</div>` : ''}
                  <div class="ai-role-body">
                    ${ri.dutyLines.map(ln => `<p>${Utils.highlightText(ln, analysis)}</p>`).join('')}
                  </div>
                  <div class="ai-role-open-hint"><i class="fa-solid fa-diagram-project"></i> Nhấn để mở toàn bộ đội hình &amp; sơ đồ triển khai</div>
                </div>`;
            }).join('')}
          </div>`;
      }

      let html = `
        ${roleSpotlightHtml}
        <div class="ai-citation-box">
          <div class="ai-citation-box-header">
            <i class="fa-solid fa-file-circle-check"></i> CĂN CỨ TÀI LIỆU GỐC &amp; VỊ TRÍ SỐ TRANG CHÍNH XÁC (${topMatches.length} nguồn phù hợp)
          </div>
          <div class="ai-citation-list">
            ${docExtracts.map((ex, idx) => {
              const m = ex.match;
              const clauseTag = ex.clauseLabel ? ` — <strong style="color:var(--cand-gold);">${Utils.escapeHtml(ex.clauseLabel)}</strong>` : '';
              return `
              <div class="ai-citation-item" data-ai-cat="${m.catId}" data-ai-item="${m.itemId}" data-ai-sub="${m.subId || ''}" title="Nhấn để mở trực tiếp tài liệu này">
                <div class="ai-citation-item-title">
                  <i class="fa-solid fa-book-bookmark" style="color:var(--cand-gold);"></i>
                  <span>[${idx + 1}] ${Utils.escapeHtml(m.sourceDoc || m.catTitle)} — <strong>${Utils.escapeHtml(m.title)}</strong>${clauseTag}</span>
                </div>
                <div class="ai-citation-item-tags">
                  <span class="ai-source-file-badge"><i class="fa-solid fa-file-lines"></i> ${Utils.escapeHtml(m.sourceFile || 'QUẢN LÝ NGHIỆP VỤ')}</span>
                  <span class="ai-source-page-badge"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(m.pageRange || 'Toàn văn')}</span>
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>

        ${roleExtracts.length ? '' : `
          <h4><i class="fa-solid fa-align-left"></i> Toàn bộ nội dung liên quan trích xuất từ tài liệu gốc:</h4>
          ${docExtracts.map((ex, idx) => `
            <div class="ai-doc-extract-card">
              <div class="ai-doc-extract-head">
                <span class="ai-doc-extract-title">[${idx + 1}] ${Utils.escapeHtml(ex.match.title)}${ex.clauseLabel ? ` <em style="color:var(--cand-gold);font-style:normal;">(${Utils.escapeHtml(ex.clauseLabel)})</em>` : ''}</span>
                <span class="ai-source-page-badge"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(ex.match.sourceFile)} • ${Utils.escapeHtml(ex.match.pageRange || 'Toàn văn')}</span>
              </div>
              <ul>
                ${ex.paragraphs.map(p => `<li>${Utils.highlightText(p, analysis)}</li>`).join('')}
              </ul>
            </div>`).join('')}
        `}
      `;

      if (allSteps.length) {
        html += `
          <h4><i class="fa-solid fa-person-running" style="color:var(--accent-blue);"></i> Trình tự các bước thực hành / triển khai liên quan:</h4>
          <ol>
            ${allSteps.slice(0, 10).map(s => `<li><strong>${Utils.escapeHtml(s.title || 'Bước')}:</strong> ${Utils.highlightText(s.content, analysis)} <em style="color:var(--cand-gold);font-size:12px;">(${Utils.escapeHtml(s.page)})</em></li>`).join('')}
          </ol>`;
      }

      if (D.answerBody) D.answerBody.innerHTML = html;

      // Plain text export
      this.currentSynthesisText =
        `TỔNG HỢP TRI THỨC NGHIỆP VỤ PCCC & CNCH (TRỢ LÝ AI)\n` +
        `TỪ KHÓA TRA CỨU: ${query.toUpperCase()}\n` +
        `========================================================================\n\n` +
        `I. CĂN CỨ TÀI LIỆU GỐC & SỐ TRANG CHÍNH XÁC:\n` +
        docExtracts.map((ex, i) => `  ${i + 1}. ${ex.match.sourceDoc} | ${ex.match.title}${ex.clauseLabel ? ' (' + ex.clauseLabel + ')' : ''}\n     Tệp: ${ex.match.sourceFile} | Vị trí: ${ex.match.pageRange}`).join('\n') + `\n\n` +
        `II. TOÀN BỘ NỘI DUNG LIÊN QUAN:\n` +
        docExtracts.map((ex, i) => `\n[${i + 1}] ${ex.match.title}${ex.clauseLabel ? ' — ' + ex.clauseLabel : ''} (${ex.match.sourceFile} - ${ex.match.pageRange}):\n- ` + ex.paragraphs.join('\n- ')).join('\n') +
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
        const analysis = Utils.analyzeQuery(q);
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
            const snippet = Utils.findBestSnippet(m.paragraphs, m.summary, analysis, m._bestParaIdx);
            const clauseBadge = m._matchedClauseLabel
              ? `<span class="dropdown-page-badge" style="background:rgba(245,158,11,0.18);color:var(--cand-gold);"><i class="fa-solid fa-scale-balanced"></i> ${Utils.escapeHtml(m._matchedClauseLabel)}</span>`
              : '';
            return `
              <div class="search-dropdown-item" data-idx="${idx}" data-cat-id="${m.catId}" data-item-id="${m.itemId}" data-sub-id="${m.subId || ''}" role="option">
                <div class="dropdown-item-top">
                  <span class="dropdown-item-cat"><i class="fa-solid fa-tag"></i> ${Utils.escapeHtml(m.catTitle.split(':')[0])}</span>
                  <div class="dropdown-item-tags">
                    ${clauseBadge}
                    <span class="dropdown-file-badge"><i class="fa-solid fa-file-lines"></i> ${Utils.escapeHtml(m.sourceFile || 'QUẢN LÝ NGHIỆP VỤ')}</span>
                    <span class="dropdown-page-badge"><i class="fa-solid fa-bookmark"></i> ${Utils.escapeHtml(m.pageRange || 'Toàn văn')}</span>
                  </div>
                </div>
                <div class="dropdown-item-title">${Utils.highlightText(m.title, analysis)}</div>
                <div class="dropdown-item-snippet">${Utils.highlightText(snippet, analysis)}</div>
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
  // 8B. AUTOMATIC DEVICE RECOGNITION & EDGE-TO-EDGE VIEWPORT ADAPTER (PRO V10)
  //     Auto-detects iPhone (17 Pro / 16 Pro / 15 / 14 / SE...), Android, Tablet
  //     Eliminates the ~1cm bottom black bar in iOS Standalone PWA (black-translucent)
  // ==========================================================================
  const DeviceAdapter = {
    profile: null,
    probeEl: null,

    init() {
      this.createSafeAreaProbe();
      this.syncViewport();

      const scheduleSync = () => {
        this.syncViewport();
        setTimeout(() => this.syncViewport(), 160);
      };
      window.addEventListener('resize', scheduleSync, { passive: true });
      window.addEventListener('orientationchange', () => {
        setTimeout(() => this.syncViewport(), 120);
        setTimeout(() => this.syncViewport(), 420);
      }, { passive: true });
      window.addEventListener('pageshow', scheduleSync, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) scheduleSync();
      });

      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', () => this.syncViewport(), { passive: true });
      }

      // iOS WebKit occasionally finalizes env(safe-area-inset-*) right after first paint
      setTimeout(() => this.syncViewport(), 180);
      setTimeout(() => this.syncViewport(), 520);
    },

    createSafeAreaProbe() {
      if (this.probeEl || !document.body) return;
      const el = document.createElement('div');
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText = [
        'position:fixed', 'top:0', 'left:0', 'width:0', 'height:0',
        'padding-top:env(safe-area-inset-top, 0px)',
        'padding-bottom:env(safe-area-inset-bottom, 0px)',
        'pointer-events:none', 'visibility:hidden', 'z-index:-1'
      ].join(';');
      document.body.appendChild(el);
      this.probeEl = el;
    },

    readSafeAreaInsets() {
      if (!this.probeEl || !window.getComputedStyle) return { top: 0, bottom: 0 };
      const cs = window.getComputedStyle(this.probeEl);
      return {
        top: Math.round(parseFloat(cs.paddingTop) || 0),
        bottom: Math.round(parseFloat(cs.paddingBottom) || 0)
      };
    },

    identifyDevice() {
      const ua = navigator.userAgent || '';
      const isIPad = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
      const isIPhone = /iPhone|iPod/i.test(ua);
      const isIOS = isIPhone || isIPad;
      const isAndroid = /Android/i.test(ua);
      const isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;

      const sw = Math.round(Math.min(window.screen.width || window.innerWidth, window.screen.height || window.innerHeight));
      const sh = Math.round(Math.max(window.screen.width || window.innerWidth, window.screen.height || window.innerHeight));
      const dpr = Math.round((window.devicePixelRatio || 1) * 10) / 10;

      let modelName = 'Máy tính / Web';
      let fallbackTop = 0;
      let hasHomeIndicator = false;

      if (isIPhone) {
        if (sw >= 436 && sh >= 948) {
          modelName = 'iPhone 17 Pro Max';
          fallbackTop = 62;
          hasHomeIndicator = true;
        } else if (sw >= 398 && sh >= 868) {
          modelName = 'iPhone 17 Pro';
          fallbackTop = 62;
          hasHomeIndicator = true;
        } else if (sw >= 428 && sh >= 930) {
          modelName = 'iPhone Pro Max';
          fallbackTop = 59;
          hasHomeIndicator = true;
        } else if (sw >= 392 && sh >= 850) {
          modelName = 'iPhone 15 / 16';
          fallbackTop = 59;
          hasHomeIndicator = true;
        } else if (sw >= 426 && sh >= 920) {
          modelName = 'iPhone Plus / Pro Max';
          fallbackTop = 47;
          hasHomeIndicator = true;
        } else if (sw >= 388 && sh >= 840) {
          modelName = 'iPhone 13 / 14';
          fallbackTop = 47;
          hasHomeIndicator = true;
        } else if (sw >= 412 && sh >= 890) {
          modelName = 'iPhone XR / 11';
          fallbackTop = 48;
          hasHomeIndicator = true;
        } else if (sw >= 374 && sh >= 810) {
          modelName = 'iPhone X / XS / mini';
          fallbackTop = 47;
          hasHomeIndicator = true;
        } else {
          modelName = 'iPhone SE';
          fallbackTop = 20;
          hasHomeIndicator = false;
        }
      } else if (isIPad) {
        modelName = 'iPad';
        fallbackTop = 24;
        hasHomeIndicator = true;
      } else if (isAndroid) {
        const mAndroid = ua.match(/Android\s+[\d\.]+;\s*([^\);]+)/i);
        const rawModel = mAndroid ? mAndroid[1].replace(/\s*Build\/.*$/i, '').trim() : '';
        modelName = (rawModel && rawModel.toUpperCase() !== 'K') ? rawModel : 'Android';
        fallbackTop = 0;
        hasHomeIndicator = false;
      } else if (window.innerWidth <= 768) {
        modelName = 'Di động';
      }

      const vw = window.innerWidth || sw;
      const tier = vw <= 375 ? 'compact' : (vw <= 415 ? 'standard' : (vw <= 768 ? 'large' : 'desktop'));

      return { isIOS, isIPhone, isIPad, isAndroid, isStandalone, sw, sh, dpr, modelName, fallbackTop, hasHomeIndicator, tier };
    },

    syncViewport() {
      const p = this.identifyDevice();
      this.profile = p;
      const root = document.documentElement;
      const body = document.body;
      if (!root || !body) return;

      const insets = this.readSafeAreaInsets();
      const winW = window.innerWidth || p.sw;
      const winH = window.innerHeight || root.clientHeight || p.sh;
      const isPortrait = winH >= winW;
      const vvH = (window.visualViewport && window.visualViewport.height) ? Math.round(window.visualViewport.height) : 0;
      const activeTag = document.activeElement && document.activeElement.tagName;
      const hasFocusedInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
      const isKeyboardOpen = Boolean(hasFocusedInput && vvH > 0 && winH > 0 && vvH < (winH - 140));

      // Exact top clearance for Dynamic Island / Notch (portrait iOS Standalone or real CSS safe-area)
      const safeTop = (p.isIOS && p.isStandalone)
        ? Math.max(insets.top, isPortrait ? p.fallbackTop : 0)
        : insets.top;

      // Compact bottom home-indicator clearance (max 16px instead of bloated 34-38px -> zero 1cm dark bar!)
      const rawBottom = insets.bottom > 0 ? insets.bottom : ((p.isIOS && p.isStandalone && p.hasHomeIndicator) ? 34 : 0);
      const safeBottomCompact = rawBottom > 0 ? Math.min(rawBottom, 16) : 0;

      // Modal top offset: cleanly clears Dynamic Island / Status bar on iPhone Standalone, sleek 18px drop elsewhere
      const modalTop = (p.isIOS && p.isStandalone)
        ? (safeTop + 6)
        : (safeTop > 0 ? safeTop + 8 : 18);

      root.style.setProperty('--safe-top', `${safeTop}px`);
      root.style.setProperty('--safe-bottom', `${rawBottom}px`);
      root.style.setProperty('--safe-bottom-compact', `${safeBottomCompact}px`);
      root.style.setProperty('--modal-top-gap', `${modalTop}px`);

      // Apply clean device adaptive classes
      body.classList.toggle('ios-device', p.isIOS);
      body.classList.toggle('android-device', p.isAndroid);
      body.classList.toggle('ios-standalone', p.isIOS && p.isStandalone);
      body.classList.toggle('pwa-standalone', p.isStandalone);
      body.classList.toggle('keyboard-open', isKeyboardOpen);
      body.classList.remove('device-compact', 'device-standard', 'device-large', 'device-desktop');
      body.classList.add(`device-${p.tier}`);

      // Clean minimal device label (e.g. "iPhone 17 Pro" — without "Tự động tối ưu cho...")
      const badge = document.getElementById('detectedDeviceBadge');
      if (badge) {
        const iconCls = p.isIOS ? 'fa-brands fa-apple' : (p.isAndroid ? 'fa-brands fa-android' : 'fa-solid fa-mobile-screen-button');
        badge.innerHTML = `<i class="${iconCls}"></i> <span>${Utils.escapeHtml(p.modelName)} (${winW}×${winH})</span>`;
      }
    }
  };

  // ==========================================================================
  // 9. MASTER APP CONTROLLER (PREFERENCES, SIDEBAR DRAWER, ROUTING)
  // ==========================================================================
  const App = {
    fontSize: 15,

    init() {
      try { DeviceAdapter.init(); } catch (e) {}
      this.restorePreferences();
      this.bindUiControls();
      this.initMobileAndPwa();

      // Self-healing guard: if 14.5MB data.js failed to load due to mobile network hiccup or stale cache,
      // automatically retry loading it once cleanly instead of leaving a blank screen!
      if (!Array.isArray(window.PCCC_DATABASE) || !window.PCCC_DATABASE.length) {
        this.recoverMissingDatabase();
        return;
      }

      this.bootWithDatabase();
    },

    bootWithDatabase() {
      Store.init();
      TreeController.init();
      ContentController.init();
      ModalService.init();
      AiAssistantService.init();
      SearchController.init();
      this.updateFooterStats();

      // Support PWA homescreen shortcuts (#ai / #home)
      const hash = window.location.hash;
      if (hash === '#home') {
        this.showDashboard();
        return;
      }

      // Open last viewed item or default TT36 Điều 1 (with guaranteed fallback if stale ID)
      let restored = false;
      try {
        const last = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEYS.LAST_VIEW) || 'null');
        if (last && Store.getCategory(last.catId) && Store.getItem(last.itemId)) {
          const validSub = last.subId && Store.getSubItem(last.subId) ? last.subId : null;
          this.selectItem(last.catId, last.itemId, validSub);
          restored = true;
        }
      } catch (e) {}
      if (!restored) {
        if (Store.getCategory(CONFIG.DEFAULT_CAT_ID) && Store.getItem(CONFIG.DEFAULT_ITEM_ID)) {
          this.selectItem(CONFIG.DEFAULT_CAT_ID, CONFIG.DEFAULT_ITEM_ID, CONFIG.DEFAULT_SUBITEM_ID);
        } else if (Store.database.length) {
          this.showDashboard();
        }
      }

      if (hash === '#ai') {
        setTimeout(() => AiAssistantService.openModal(), 200);
      }
    },

    recoverMissingDatabase() {
      const inner = document.getElementById('contentInner');
      if (inner) {
        inner.innerHTML = `
          <div style="max-width:480px;margin:36px auto;padding:22px;border-radius:14px;background:var(--bg-card);border:1px solid var(--border-color);text-align:center;">
            <i class="fa-solid fa-spinner fa-spin" style="font-size:28px;color:var(--cand-gold);margin-bottom:12px;"></i>
            <h3 style="margin:0 0 8px;font-size:16px;color:var(--text-primary);">Đang tải dữ liệu tài liệu CC &amp; CNCH...</h3>
            <p style="margin:0 0 14px;font-size:13px;color:var(--text-secondary);line-height:1.6;">Vui lòng chờ vài giây trong lần cập nhật đầu tiên (dữ liệu 8 chuyên mục sẽ tự lưu Offline cho các lần mở sau).</p>
          </div>`;
      }
      const script = document.createElement('script');
      script.src = 'js/data.js?v=25&retry=' + Date.now();
      script.onload = () => {
        if (Array.isArray(window.PCCC_DATABASE) && window.PCCC_DATABASE.length) {
          this.bootWithDatabase();
        } else {
          this.showDatabaseRetryCard();
        }
      };
      script.onerror = () => this.showDatabaseRetryCard();
      document.body.appendChild(script);
    },

    showDatabaseRetryCard() {
      const inner = document.getElementById('contentInner');
      if (!inner) return;
      inner.innerHTML = `
        <div style="max-width:480px;margin:36px auto;padding:22px;border-radius:14px;background:var(--bg-card);border:1px solid rgba(239,68,68,0.45);text-align:center;">
          <i class="fa-solid fa-triangle-exclamation" style="font-size:30px;color:#f87171;margin-bottom:10px;"></i>
          <h3 style="margin:0 0 8px;font-size:16px;color:var(--text-primary);">Chưa tải xong kho dữ liệu tài liệu</h3>
          <p style="margin:0 0 16px;font-size:13px;color:var(--text-secondary);line-height:1.6;">Kết nối mạng vừa bị gián đoạn hoặc bộ nhớ đệm cũ bị lỗi. Nhấn nút bên dưới để làm mới sạch và tải lại ngay.</p>
          <button type="button" class="btn-tactical btn-primary" id="btnForceRecoverData" style="margin:0 auto;padding:10px 18px;">
            <i class="fa-solid fa-arrows-rotate"></i> Tải lại dữ liệu ngay
          </button>
        </div>`;
      const btn = document.getElementById('btnForceRecoverData');
      if (btn) {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang làm mới...';
          try {
            if ('caches' in window) {
              const keys = await caches.keys();
              await Promise.all(keys.map(k => caches.delete(k)));
            }
            if ('serviceWorker' in navigator) {
              const regs = await navigator.serviceWorker.getRegistrations();
              await Promise.all(regs.map(r => r.unregister().catch(() => {})));
            }
          } catch (e) {}
          location.href = location.pathname + '?reload=' + Date.now();
        });
      }
    },

    initMobileAndPwa() {
      // 0. Sync adaptive device profile & edge-to-edge viewport variables
      DeviceAdapter.syncViewport();

      // 1. Cleanly migrate off legacy sw.js & register Offline Service Worker V20 (Network-First for data.js!)
      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          const cleanups = regs
            .filter((r) => r.active && r.active.scriptURL && /\/sw\.js(\?|$)/i.test(r.active.scriptURL))
            .map((r) => r.unregister());
          return Promise.all(cleanups);
        }).catch(() => {}).finally(() => {
          navigator.serviceWorker.register('./service-worker.js?v=24').then((reg) => {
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

      // One-tap Refresh App Cache & Data (safe clean reload that unregisters stale SW cleanly)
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
              await Promise.all(regs.map(r => r.unregister().catch(() => {})));
            }
          } catch (e) {}
          location.href = location.pathname + '?v=' + Date.now();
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
