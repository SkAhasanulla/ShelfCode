/**
 * ShelfCode — Zero-Dependency GitHub Sections & Pages Code Library CMS
 * Manifest (data.json) + Type-Wise Split JSON Sharded Index Architecture
 * Pure Vanilla JavaScript (ES Module), ready for static hosting on Cloudflare Pages.
 */

const STORAGE_KEY = 'shelfcode_github_config';
const VIEW_STORAGE_KEY = 'shelfcode_active_view';
const THEME_STORAGE_KEY = 'shelfcode_theme';
const CACHE_PREFIX = 'shelfcode_cache::';
const MANIFEST_FILE_PATH = 'data.json';
const MANIFEST_SCHEMA_VERSION = 2;
const GITHUB_API_BASE = 'https://api.github.com';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

const IMAGE_DB_NAME = 'shelfcode_image_cache';
const IMAGE_DB_VERSION = 1;
const IMAGE_STORE_NAME = 'images';
const WEBP_MAX_WIDTH = 1280;
const WEBP_MAX_HEIGHT = 4000;
const WEBP_QUALITY = 0.82;
const TALL_ASPECT_THRESHOLD = 0.9;
const PREVIEW_MIN_WIDTH = 320;
const DEFAULT_UPLOAD_DROPZONE_TEXT =
  'Click, drop, or press Ctrl+V to attach a preview image (auto-compressed to preview.webp)';

const DEFAULT_CATEGORY = 'Uncategorized';
const ADD_NEW_CATEGORY_VALUE = '__add_new__';

/**
 * Extensible Type Registry — add future types (e.g., template -> templates/index.json)
 * by adding a single entry here.
 */
const INDEX_TYPES = {
  section: {
    key: 'section',
    label: 'Section',
    pluralLabel: 'Sections',
    folderRoot: 'sections',
    indexPath: 'sections/index.json',
    defaultCategories: [
      'Hero Section',
      'Footer Section',
      'Header / Navbar',
      'Bento Grid',
      'Pricing Table',
      'CTA',
      'Features',
    ],
  },
  page: {
    key: 'page',
    label: 'Page',
    pluralLabel: 'Pages',
    folderRoot: 'pages',
    indexPath: 'pages/index.json',
    defaultCategories: [
      'Landing Page',
      'Home Page',
      'About Us',
      'Contact Page',
      'Portfolio',
      'E-Commerce',
      'Education / School',
      'Restaurant / Hotel',
      'Clinic / Healthcare',
    ],
  },
};

const INDEX_TYPE_KEYS = Object.keys(INDEX_TYPES);

const CODE_FILE_SLOTS = [
  { key: 'html', filename: 'index.html', label: 'HTML' },
  { key: 'css', filename: 'style.css', label: 'CSS' },
  { key: 'js', filename: 'script.js', label: 'JavaScript' },
  { key: 'other', filename: 'notes.txt', label: 'Notes' },
];

/* ============================================================================
   Manifest & Type Map Helpers
   ============================================================================ */

function createEmptyTypeMap(factory) {
  const map = {};
  INDEX_TYPE_KEYS.forEach((key) => {
    map[key] = factory(key);
  });
  return map;
}

function createEmptyManifest(timestamp = new Date().toISOString()) {
  const indexes = {};
  const customCategories = {};
  INDEX_TYPE_KEYS.forEach((key) => {
    indexes[key] = {
      path: INDEX_TYPES[key].indexPath,
      count: 0,
      updatedAt: timestamp,
    };
    customCategories[key] = [];
  });
  return {
    schemaVersion: MANIFEST_SCHEMA_VERSION,
    updatedAt: timestamp,
    indexes,
    customCategories,
  };
}

function loadSavedView() {
  try {
    const saved = sessionStorage.getItem(VIEW_STORAGE_KEY);
    if (saved === 'all' || INDEX_TYPES[saved]) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'all';
}

function loadSavedTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  const attr = document.documentElement.getAttribute('data-theme');
  return attr === 'light' ? 'light' : 'dark';
}

/* ============================================================================
   Application State
   ============================================================================ */

const state = {
  theme: loadSavedTheme(),
  config: loadConfig(),
  manifest: createEmptyManifest(),
  manifestSha: null,
  isLegacyManifest: false,
  isMigrating: false,

  // Sharded per-type items & loading state
  itemsByType: createEmptyTypeMap(() => []),
  indexShas: createEmptyTypeMap(() => null),
  indexSyncedTimestamps: createEmptyTypeMap(() => null),
  loadedTypes: new Set(),
  loadingTypes: new Set(),

  isManifestLoading: false,
  isSaving: false,
  syncStatus: 'idle', // 'idle' | 'cached' | 'syncing' | 'synced' | 'error'

  // Filters & Navigation
  activeView: loadSavedView(), // 'all' | 'section' | 'page'
  activeCategory: 'all',
  searchQuery: '',
  activeTag: null,
  sortBy: 'newest',

  // Viewer Modal & Live Preview
  viewingItemId: null,
  activeViewerTab: 'html',
  viewerTabLockedByUser: false,
  viewerFullscreen: false,
  viewerHasPreviewImage: false,
  viewerImageUrl: '',
  viewerImageDimensions: '',
  viewerLoadedCode: null,
  isLoadingViewerCode: false,
  previewViewport: 'desktop', // 'desktop' | 'tablet' | 'mobile' | 'custom'
  previewCustomWidth: null,
  isResizingPreview: false,
  previewBlobUrl: null,
  currentPreviewId: null,
  previewRenderSeq: 0,

  // Delete Modal
  pendingDeleteId: null,

  // Add / Edit Form State
  formType: 'section',
  lastValidCategory: DEFAULT_CATEGORY,
  selectedImageFile: null,
  selectedImageAsset: null, // { blob, objectUrl, mime, filename, width, height, originalSize, compressedSize, wasCompressed }
  isCompressingImage: false,
  existingImagePath: '',
  existingImageUrl: '',
  existingImageFilename: '',
  removeExistingImage: false,
  isLoadingEditCode: false,

  // Session Caches
  codeCache: new Map(), // `${id}@${updatedAt}` -> { html, css, js, other }
  codeInFlight: new Map(), // `${id}@${updatedAt}` -> Promise<{ html, css, js, other }>
  imageCache: new Map(), // `${owner}/${repo}/${branch}::${repoPath}::${version}` -> { objectUrl, blob, mime, repoPath, prefix }
  imageInFlight: new Map(), // cacheKey -> Promise
};

/* ============================================================================
   DOM References
   ============================================================================ */

const dom = {
  syncProgressBar: document.getElementById('syncProgressBar'),
  sidebar: document.getElementById('sidebar'),
  sidebarBackdrop: document.getElementById('sidebarBackdrop'),
  openSidebarBtn: document.getElementById('openSidebarBtn'),
  closeSidebarBtn: document.getElementById('closeSidebarBtn'),
  brandResetLink: document.getElementById('brandResetLink'),

  navAllItemsBtn: document.getElementById('navAllItemsBtn'),
  navSectionsBtn: document.getElementById('navSectionsBtn'),
  navPagesBtn: document.getElementById('navPagesBtn'),
  countAllItems: document.getElementById('countAllItems'),
  countSections: document.getElementById('countSections'),
  countPages: document.getElementById('countPages'),
  navAddItemBtn: document.getElementById('navAddItemBtn'),
  navSettingsBtn: document.getElementById('navSettingsBtn'),

  sidebarTagList: document.getElementById('sidebarTagList'),
  clearTagFilterBtn: document.getElementById('clearTagFilterBtn'),
  sidebarRepoName: document.getElementById('sidebarRepoName'),
  sidebarRepoMeta: document.getElementById('sidebarRepoMeta'),
  sidebarConfigBtn: document.getElementById('sidebarConfigBtn'),

  topbarContextLabel: document.getElementById('topbarContextLabel'),
  workspaceTitle: document.getElementById('workspaceTitle'),
  syncStatusBadge: document.getElementById('syncStatusBadge'),
  refreshBtn: document.getElementById('refreshBtn'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  headerAddItemBtn: document.getElementById('headerAddItemBtn'),

  migrationBanner: document.getElementById('migrationBanner'),
  migrationBannerDesc: document.getElementById('migrationBannerDesc'),
  migrateNowBtn: document.getElementById('migrateNowBtn'),
  migrateNowBtnLabel: document.getElementById('migrateNowBtnLabel'),

  resultsCountText: document.getElementById('resultsCountText'),
  searchInput: document.getElementById('searchInput'),
  clearSearchBtn: document.getElementById('clearSearchBtn'),
  categoryFilterSelect: document.getElementById('categoryFilterSelect'),
  sortSelect: document.getElementById('sortSelect'),
  tagFilterBar: document.getElementById('tagFilterBar'),

  errorBanner: document.getElementById('errorBanner'),
  errorBannerTitle: document.getElementById('errorBannerTitle'),
  errorBannerMessage: document.getElementById('errorBannerMessage'),
  errorRetryBtn: document.getElementById('errorRetryBtn'),
  errorSettingsBtn: document.getElementById('errorSettingsBtn'),

  setupState: document.getElementById('setupState'),
  setupOpenSettingsBtn: document.getElementById('setupOpenSettingsBtn'),

  emptyLibraryState: document.getElementById('emptyLibraryState'),
  emptyStateTitle: document.getElementById('emptyStateTitle'),
  emptyStateDesc: document.getElementById('emptyStateDesc'),
  emptyPrimaryActionBtn: document.getElementById('emptyPrimaryActionBtn'),
  emptyResetFiltersBtn: document.getElementById('emptyResetFiltersBtn'),

  loadingGrid: document.getElementById('loadingGrid'),
  sectionsGrid: document.getElementById('sectionsGrid'),

  // Settings Modal
  settingsModal: document.getElementById('settingsModal'),
  settingsForm: document.getElementById('settingsForm'),
  ghOwner: document.getElementById('ghOwner'),
  ghRepo: document.getElementById('ghRepo'),
  ghBranch: document.getElementById('ghBranch'),
  ghToken: document.getElementById('ghToken'),
  toggleTokenVisibilityBtn: document.getElementById('toggleTokenVisibilityBtn'),
  testConnectionBtn: document.getElementById('testConnectionBtn'),
  clearSettingsBtn: document.getElementById('clearSettingsBtn'),
  connectionTestResult: document.getElementById('connectionTestResult'),

  // Add / Edit Item Modal
  sectionFormModal: document.getElementById('sectionFormModal'),
  sectionFormModalTitle: document.getElementById('sectionFormModalTitle'),
  sectionFormModalSubtitle: document.getElementById('sectionFormModalSubtitle'),
  sectionForm: document.getElementById('sectionForm'),
  editingSectionId: document.getElementById('editingSectionId'),
  typeToggleSection: document.getElementById('typeToggleSection'),
  typeTogglePage: document.getElementById('typeTogglePage'),
  targetFolderPreview: document.getElementById('targetFolderPreview'),
  sectionTitle: document.getElementById('sectionTitle'),
  sectionCategory: document.getElementById('sectionCategory'),
  customCategoryBox: document.getElementById('customCategoryBox'),
  customCategoryInput: document.getElementById('customCategoryInput'),
  addCustomCategoryBtn: document.getElementById('addCustomCategoryBtn'),
  cancelCustomCategoryBtn: document.getElementById('cancelCustomCategoryBtn'),
  sectionTags: document.getElementById('sectionTags'),
  sectionImageInput: document.getElementById('sectionImageInput'),
  imageDropzone: document.getElementById('imageDropzone'),
  uploadDropzoneLabel: document.getElementById('uploadDropzoneLabel'),
  imagePreviewBox: document.getElementById('imagePreviewBox'),
  imagePreviewImg: document.getElementById('imagePreviewImg'),
  imagePreviewName: document.getElementById('imagePreviewName'),
  imagePreviewSub: document.getElementById('imagePreviewSub'),
  removeImageBtn: document.getElementById('removeImageBtn'),
  editCodeLoadingNotice: document.getElementById('editCodeLoadingNotice'),
  sectionHtml: document.getElementById('sectionHtml'),
  sectionCss: document.getElementById('sectionCss'),
  sectionJs: document.getElementById('sectionJs'),
  sectionOther: document.getElementById('sectionOther'),
  submitSectionBtn: document.getElementById('submitSectionBtn'),
  submitSectionBtnLabel: document.getElementById('submitSectionBtnLabel'),

  // Viewer Modal
  viewerModal: document.getElementById('viewerModal'),
  viewerDialog: document.getElementById('viewerDialog'),
  viewerTitle: document.getElementById('viewerTitle'),
  viewerTypeBadge: document.getElementById('viewerTypeBadge'),
  viewerCategoryBadge: document.getElementById('viewerCategoryBadge'),
  viewerMeta: document.getElementById('viewerMeta'),
  viewerHeaderPathRow: document.getElementById('viewerHeaderPathRow'),
  viewerHeaderFolderPath: document.getElementById('viewerHeaderFolderPath'),
  viewerHeaderCopyPathBtn: document.getElementById('viewerHeaderCopyPathBtn'),
  viewerEditBtn: document.getElementById('viewerEditBtn'),
  viewerDeleteBtn: document.getElementById('viewerDeleteBtn'),
  viewerFullscreenBtn: document.getElementById('viewerFullscreenBtn'),
  viewerWorkspace: document.getElementById('viewerWorkspace'),
  viewerLeftCol: document.getElementById('viewerLeftCol'),
  viewerRightCol: document.getElementById('viewerRightCol'),
  viewerSnapshotStatus: document.getElementById('viewerSnapshotStatus'),
  viewerSnapshotMedia: document.getElementById('viewerSnapshotMedia'),
  viewerSnapshotViewport: document.getElementById('viewerSnapshotViewport'),
  viewerSnapshotEmpty: document.getElementById('viewerSnapshotEmpty'),
  viewerEmptyFilesList: document.getElementById('viewerEmptyFilesList'),
  viewerImageTrigger: document.getElementById('viewerImageTrigger'),
  viewerImageZoomBtn: document.getElementById('viewerImageZoomBtn'),
  viewerOpenLiveBtn: document.getElementById('viewerOpenLiveBtn'),
  viewerLaunchLiveBtn: document.getElementById('viewerLaunchLiveBtn'),
  viewerAddSnapshotBtn: document.getElementById('viewerAddSnapshotBtn'),
  viewerImage: document.getElementById('viewerImage'),
  viewerFolderPath: document.getElementById('viewerFolderPath'),
  viewerCopyPathBtn: document.getElementById('viewerCopyPathBtn'),
  viewerLeftMeta: document.getElementById('viewerLeftMeta'),
  viewerTabsPreviewInfo: document.getElementById('viewerTabsPreviewInfo'),
  viewerFileSubheader: document.getElementById('viewerFileSubheader'),
  viewerFileName: document.getElementById('viewerFileName'),
  viewerCodeInfo: document.getElementById('viewerCodeInfo'),
  copyCodeBtn: document.getElementById('copyCodeBtn'),
  copyCodeBtnLabel: document.getElementById('copyCodeBtnLabel'),
  viewerLoadingState: document.getElementById('viewerLoadingState'),
  viewerCodeSurface: document.getElementById('viewerCodeSurface'),
  viewerCodeEmpty: document.getElementById('viewerCodeEmpty'),
  viewerCodeFrame: document.getElementById('viewerCodeFrame'),
  viewerLineNumbers: document.getElementById('viewerLineNumbers'),
  viewerCodeContent: document.getElementById('viewerCodeContent'),
  viewerPreviewSurface: document.getElementById('viewerPreviewSurface'),
  previewWidthReadout: document.getElementById('previewWidthReadout'),
  previewReloadBtn: document.getElementById('previewReloadBtn'),
  previewOpenTabBtn: document.getElementById('previewOpenTabBtn'),
  previewErrorBar: document.getElementById('previewErrorBar'),
  previewErrorText: document.getElementById('previewErrorText'),
  dismissPreviewErrorBtn: document.getElementById('dismissPreviewErrorBtn'),
  viewerPreviewLoading: document.getElementById('viewerPreviewLoading'),
  viewerPreviewEmpty: document.getElementById('viewerPreviewEmpty'),
  previewStage: document.getElementById('previewStage'),
  previewResizableWrap: document.getElementById('previewResizableWrap'),
  previewResizeLeft: document.getElementById('previewResizeLeft'),
  previewResizeRight: document.getElementById('previewResizeRight'),
  previewFrameShell: document.getElementById('previewFrameShell'),
  previewDragBadge: document.getElementById('previewDragBadge'),
  viewerPreviewIframe: document.getElementById('viewerPreviewIframe'),

  // Delete Confirmation Modal
  deleteModal: document.getElementById('deleteModal'),
  deleteSectionName: document.getElementById('deleteSectionName'),
  deleteFolderPath: document.getElementById('deleteFolderPath'),
  confirmDeleteBtn: document.getElementById('confirmDeleteBtn'),

  // Full-Size Image Lightbox Modal
  imageLightboxModal: document.getElementById('imageLightboxModal'),
  lightboxTitle: document.getElementById('lightboxTitle'),
  lightboxMeta: document.getElementById('lightboxMeta'),
  lightboxImage: document.getElementById('lightboxImage'),
  closeLightboxBtn: document.getElementById('closeLightboxBtn'),

  // Toast container
  toastContainer: document.getElementById('toastContainer'),
};

/* ============================================================================
   Local Storage Config & Namespaced Repository Cache
   ============================================================================ */

function sanitizeRepoConfig(raw = {}) {
  let owner = String(raw.owner || '').trim();
  let repo = String(raw.repo || '').trim();
  let branch = String(raw.branch || 'main').trim() || 'main';
  const token = String(raw.token || '').trim();

  const urlPattern = /(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)/i;
  const repoUrlMatch = repo.match(urlPattern);
  const ownerUrlMatch = owner.match(urlPattern);

  if (repoUrlMatch) {
    if (!owner) owner = repoUrlMatch[1];
    repo = repoUrlMatch[2];
  } else if (ownerUrlMatch) {
    owner = ownerUrlMatch[1];
    if (!repo) repo = ownerUrlMatch[2];
  }

  if (repo.includes('/')) {
    const parts = repo.split('/').filter(Boolean);
    if (parts.length >= 2) {
      if (!owner || owner.toLowerCase() === parts[0].toLowerCase()) {
        owner = parts[0];
      }
      repo = parts[1];
    }
  }

  owner = owner.replace(/^@/, '').replace(/^\/+|\/+$/g, '');
  repo = repo.replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  branch = branch.replace(/^refs\/heads\//, '').replace(/^\/+|\/+$/g, '') || 'main';

  return { owner, repo, branch, token };
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { owner: '', repo: '', branch: 'main', token: '' };
    }
    return sanitizeRepoConfig(JSON.parse(raw));
  } catch {
    return { owner: '', repo: '', branch: 'main', token: '' };
  }
}

function saveConfigToStorage(config) {
  const sanitized = sanitizeRepoConfig(config);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
  state.config = sanitized;
  return sanitized;
}

function getCacheNamespace(cfg = state.config) {
  return `${CACHE_PREFIX}${cfg.owner.toLowerCase()}/${cfg.repo.toLowerCase()}/${cfg.branch}`;
}

function getManifestCacheKey(cfg = state.config) {
  return `${getCacheNamespace(cfg)}::manifest`;
}

function getIndexCacheKey(type, cfg = state.config) {
  return `${getCacheNamespace(cfg)}::index::${type}`;
}

function readCachedManifest(cfg = state.config) {
  if (!hasRepoConfig(cfg)) return null;
  try {
    const raw = localStorage.getItem(getManifestCacheKey(cfg));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.manifest) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedManifest(manifest, isLegacyManifest = false, cfg = state.config) {
  if (!hasRepoConfig(cfg)) return;
  try {
    localStorage.setItem(
      getManifestCacheKey(cfg),
      JSON.stringify({
        manifest,
        isLegacyManifest,
        cachedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function readCachedTypeIndex(type, cfg = state.config) {
  if (!hasRepoConfig(cfg) || !INDEX_TYPES[type]) return null;
  try {
    const raw = localStorage.getItem(getIndexCacheKey(type, cfg));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return null;
    return {
      items: parsed.items.map(normalizeItem),
      manifestUpdatedAt: parsed.manifestUpdatedAt || null,
      cachedAt: parsed.cachedAt || null,
    };
  } catch {
    return null;
  }
}

function writeCachedTypeIndex(type, items, manifestUpdatedAt, cfg = state.config) {
  if (!hasRepoConfig(cfg) || !INDEX_TYPES[type]) return;
  try {
    localStorage.setItem(
      getIndexCacheKey(type, cfg),
      JSON.stringify({
        items: items.map(serializeItemForIndex),
        manifestUpdatedAt: manifestUpdatedAt || null,
        cachedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function clearRepoBrowserCache(cfg = state.config) {
  if (!hasRepoConfig(cfg)) return;
  try {
    localStorage.removeItem(getManifestCacheKey(cfg));
    INDEX_TYPE_KEYS.forEach((type) => {
      localStorage.removeItem(getIndexCacheKey(type, cfg));
    });
  } catch {
    // Ignore storage errors
  }
}

function clearSessionCaches({ includeIndexedDB = false, cfg = state.config } = {}) {
  state.codeCache.clear();
  state.imageCache.forEach((entry) => {
    if (entry?.objectUrl) {
      URL.revokeObjectURL(entry.objectUrl);
    }
  });
  state.imageCache.clear();
  state.imageInFlight.clear();
  if (includeIndexedDB && hasRepoConfig(cfg)) {
    idbClearImagesForRepo(cfg);
  }
}

function resetInMemoryLibraryState() {
  state.manifest = createEmptyManifest();
  state.manifestSha = null;
  state.isLegacyManifest = false;
  state.itemsByType = createEmptyTypeMap(() => []);
  state.indexShas = createEmptyTypeMap(() => null);
  state.indexSyncedTimestamps = createEmptyTypeMap(() => null);
  state.loadedTypes.clear();
  state.loadingTypes.clear();
  state.syncStatus = 'idle';
  clearSessionCaches();
}

function clearConfigStorage() {
  const prevConfig = { ...state.config };
  clearRepoBrowserCache(prevConfig);
  clearSessionCaches({ includeIndexedDB: true, cfg: prevConfig });
  localStorage.removeItem(STORAGE_KEY);
  state.config = { owner: '', repo: '', branch: 'main', token: '' };
  state.activeView = 'all';
  state.activeCategory = 'all';
  state.activeTag = null;
  state.searchQuery = '';
  resetInMemoryLibraryState();
}

function hasRepoConfig(cfg = state.config) {
  return Boolean(cfg.owner && cfg.repo);
}

function hasWriteConfig(cfg = state.config) {
  return Boolean(cfg.owner && cfg.repo && cfg.token);
}

/* ============================================================================
   UTF-8 Safe Base64, Binary, Tag Sanitization & Slug Utilities
   ============================================================================ */

function encodeBase64UTF8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function decodeBase64UTF8(base64) {
  const cleaned = String(base64 || '').replace(/\s/g, '');
  if (!cleaned) return '';
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function base64ToBlob(base64, mimeType) {
  const cleaned = String(base64 || '').replace(/\s/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        reject(new Error('Could not read image data.'));
        return;
      }
      resolve({
        dataUrl: result,
        base64: result.slice(commaIndex + 1),
      });
    };
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

async function blobToBase64(blob) {
  const { base64 } = await readFileAsBase64(blob);
  return base64;
}

function formatFileSize(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function loadImageElementFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const tempUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(tempUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      reject(new Error('Could not decode image for compression.'));
    };
    img.src = tempUrl;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    try {
      canvas.toBlob((blob) => resolve(blob || null), type, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Compresses raster images client-side using an offscreen <canvas> into WebP
 * (quality 0.82, max width 1280px, aspect ratio preserved, extreme heights capped at 4000px).
 * SVGs and browsers without WebP canvas encoding gracefully keep the original format.
 */
async function compressImageToWebP(file) {
  const originalMime = file.type || getMimeFromPath(file.name || '');
  const originalExt = getFileExtensionFromFile(file);

  if (originalMime === 'image/svg+xml' || originalExt === 'svg') {
    return {
      blob: file,
      mime: 'image/svg+xml',
      filename: 'preview.svg',
      width: 0,
      height: 0,
      originalSize: file.size,
      compressedSize: file.size,
      wasCompressed: false,
    };
  }

  try {
    const img = await loadImageElementFromBlob(file);
    const naturalWidth = img.naturalWidth || img.width || 0;
    const naturalHeight = img.naturalHeight || img.height || 0;

    if (!naturalWidth || !naturalHeight) {
      return {
        blob: file,
        mime: originalMime,
        filename: `preview.${originalExt}`,
        width: 0,
        height: 0,
        originalSize: file.size,
        compressedSize: file.size,
        wasCompressed: false,
      };
    }

    let targetWidth = naturalWidth;
    let targetHeight = naturalHeight;

    if (targetWidth > WEBP_MAX_WIDTH) {
      const scale = WEBP_MAX_WIDTH / targetWidth;
      targetWidth *= scale;
      targetHeight *= scale;
    }

    if (targetHeight > WEBP_MAX_HEIGHT) {
      const scale = WEBP_MAX_HEIGHT / targetHeight;
      targetWidth *= scale;
      targetHeight *= scale;
    }

    targetWidth = Math.max(1, Math.round(targetWidth));
    targetHeight = Math.max(1, Math.round(targetHeight));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const webpBlob = await canvasToBlob(canvas, 'image/webp', WEBP_QUALITY);
    if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
      return {
        blob: webpBlob,
        mime: 'image/webp',
        filename: 'preview.webp',
        width: targetWidth,
        height: targetHeight,
        originalSize: file.size,
        compressedSize: webpBlob.size,
        wasCompressed: true,
      };
    }

    return {
      blob: file,
      mime: originalMime,
      filename: `preview.${originalExt}`,
      width: naturalWidth,
      height: naturalHeight,
      originalSize: file.size,
      compressedSize: file.size,
      wasCompressed: false,
    };
  } catch {
    return {
      blob: file,
      mime: originalMime,
      filename: `preview.${originalExt}`,
      width: 0,
      height: 0,
      originalSize: file.size,
      compressedSize: file.size,
      wasCompressed: false,
    };
  }
}

function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `item_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function slugify(value, fallback = 'item') {
  return (
    String(value || fallback)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || fallback
  );
}

function getFileExtensionFromFile(file) {
  const nameMatch = String(file.name || '').match(/\.([a-zA-Z0-9]+)$/);
  if (nameMatch) {
    return nameMatch[1].toLowerCase();
  }
  const mimeMap = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
  };
  return mimeMap[file.type] || 'png';
}

function getFileExtensionFromPath(filePath) {
  const match = String(filePath || '').match(/\.([a-zA-Z0-9]+)(?:[?#]|$)/);
  return match ? match[1].toLowerCase() : 'png';
}

function getMimeFromPath(filePath) {
  const ext = getFileExtensionFromPath(filePath);
  const map = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
  };
  return map[ext] || 'image/png';
}

/**
 * Tag Sanitization:
 * Splits by comma, strips stray leading/trailing punctuation (e.g. periods, commas, hashes),
 * normalizes spacing and lowercase formatting, and deduplicates automatically.
 */
function sanitizeSingleTag(rawTag) {
  return String(rawTag || '')
    .trim()
    .replace(/^[\s.,;:!?#@'"`~_\-()/\\[\]{}|]+|[\s.,;:!?#@'"`~_\-()/\\[\]{}|]+$/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function parseTagsInput(raw) {
  const parts = Array.isArray(raw) ? raw : String(raw || '').split(',');
  const seen = new Set();
  const result = [];
  parts.forEach((part) => {
    const cleaned = sanitizeSingleTag(part);
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  });
  return result;
}

function formatDate(isoString) {
  if (!isoString) return 'Unknown date';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function countLines(text) {
  if (!text) return 0;
  return text.split(/\r\n|\r|\n/).length;
}

function isSafeImageUrl(url) {
  if (!url) return false;
  if (url.startsWith('data:image/') || url.startsWith('blob:')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeCategoryName(raw) {
  const cleaned = String(raw || '').trim();
  return cleaned || DEFAULT_CATEGORY;
}

function normalizeTypeKey(rawType) {
  return INDEX_TYPES[rawType] ? rawType : 'section';
}

function getAllLoadedItems() {
  const merged = [];
  INDEX_TYPE_KEYS.forEach((type) => {
    if (state.loadedTypes.has(type)) {
      merged.push(...state.itemsByType[type]);
    }
  });
  return merged;
}

function findLoadedItemById(itemId) {
  for (const type of INDEX_TYPE_KEYS) {
    const found = state.itemsByType[type].find((it) => it.id === itemId);
    if (found) return found;
  }
  return null;
}

function getCategoriesForType(type, extraCategory = '') {
  const key = normalizeTypeKey(type);
  const defaults = INDEX_TYPES[key].defaultCategories || [];
  const custom = state.manifest.customCategories?.[key] || [];
  const combined = [];
  const seenLower = new Set([DEFAULT_CATEGORY.toLowerCase()]);

  const pushUnique = (cat) => {
    const clean = String(cat || '').trim();
    if (!clean) return;
    const lower = clean.toLowerCase();
    if (!seenLower.has(lower)) {
      seenLower.add(lower);
      combined.push(clean);
    }
  };

  defaults.forEach(pushUnique);
  custom.forEach(pushUnique);
  (state.itemsByType[key] || []).forEach((it) => pushUnique(it.category));
  if (extraCategory) {
    pushUnique(extraCategory);
  }

  return combined;
}

function buildUniqueFolderPath(type, category, title, peerItems = [], excludeId = null) {
  const typeDef = INDEX_TYPES[normalizeTypeKey(type)];
  const catSlug = slugify(normalizeCategoryName(category), 'uncategorized');
  const titleSlug = slugify(title, 'item');
  const basePath = `${typeDef.folderRoot}/${catSlug}/${titleSlug}`;

  const usedPaths = new Set(
    peerItems
      .filter((it) => it.id !== excludeId && it.folderPath)
      .map((it) => it.folderPath.toLowerCase())
  );

  if (!usedPaths.has(basePath.toLowerCase())) {
    return basePath;
  }

  let suffix = 2;
  while (usedPaths.has(`${basePath}-${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${basePath}-${suffix}`;
}

function getItemImageRepoPath(item) {
  if (item.folderPath && item.files?.image) {
    return `${item.folderPath}/${item.files.image}`;
  }
  if (item.legacyImagePath) {
    return item.legacyImagePath;
  }
  return '';
}

function getItemCacheKey(item) {
  return `${item.id}@${item.updatedAt || item.createdAt || ''}`;
}

/* ============================================================================
   Manifest & Item Normalization / Serialization
   ============================================================================ */

function normalizeCustomCategories(raw) {
  const result = {};
  INDEX_TYPE_KEYS.forEach((key) => {
    const list = Array.isArray(raw?.[key]) ? raw[key] : [];
    const seen = new Set([DEFAULT_CATEGORY.toLowerCase()]);
    const cleaned = [];
    list.forEach((entry) => {
      const trimmed = String(entry || '').trim();
      if (trimmed && !seen.has(trimmed.toLowerCase())) {
        seen.add(trimmed.toLowerCase());
        cleaned.push(trimmed);
      }
    });
    result[key] = cleaned;
  });
  return result;
}

function normalizeManifestObject(raw) {
  const now = new Date().toISOString();
  const base = createEmptyManifest(raw?.updatedAt || now);
  base.updatedAt = typeof raw?.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now;
  base.customCategories = normalizeCustomCategories(raw?.customCategories);

  INDEX_TYPE_KEYS.forEach((key) => {
    const rawIdx = raw?.indexes?.[key];
    base.indexes[key] = {
      path: typeof rawIdx?.path === 'string' && rawIdx.path ? rawIdx.path : INDEX_TYPES[key].indexPath,
      count: Number.isFinite(Number(rawIdx?.count)) ? Math.max(0, Number(rawIdx.count)) : 0,
      updatedAt:
        typeof rawIdx?.updatedAt === 'string' && rawIdx.updatedAt
          ? rawIdx.updatedAt
          : base.updatedAt,
    };
  });

  return base;
}

function normalizeItem(raw) {
  const createdAt = raw.createdAt || raw.date || new Date().toISOString();
  const updatedAt = raw.updatedAt || createdAt;
  const type = normalizeTypeKey(raw.type);
  const category = normalizeCategoryName(raw.category);
  const folderPath =
    typeof raw.folderPath === 'string' ? raw.folderPath.replace(/^\/+|\/+$/g, '') : '';
  const isLegacy = !folderPath;
  const tags = parseTagsInput(raw.tags);

  if (isLegacy) {
    const html = typeof raw.html === 'string' ? raw.html : '';
    const css = typeof raw.css === 'string' ? raw.css : '';
    const js = typeof raw.js === 'string' ? raw.js : '';
    const other = typeof raw.other === 'string' ? raw.other : '';
    const legacyImageUrl = typeof raw.imageUrl === 'string' ? raw.imageUrl : '';
    const legacyImagePath = typeof raw.imagePath === 'string' ? raw.imagePath : '';

    return {
      id: String(raw.id || generateId()),
      type,
      title: String(raw.title || 'Untitled Item'),
      category,
      tags,
      folderPath: '',
      files: {
        html: html.trim() ? 'index.html' : null,
        css: css.trim() ? 'style.css' : null,
        js: js.trim() ? 'script.js' : null,
        other: other.trim() ? 'notes.txt' : null,
        image: legacyImagePath
          ? legacyImagePath.split('/').pop()
          : legacyImageUrl
            ? 'preview'
            : null,
      },
      createdAt,
      updatedAt,
      isLegacy: true,
      legacyCode: { html, css, js, other },
      legacyImageUrl,
      legacyImagePath,
    };
  }

  const rawFiles = raw.files || {};
  return {
    id: String(raw.id || generateId()),
    type,
    title: String(raw.title || 'Untitled Item'),
    category,
    tags,
    folderPath,
    files: {
      html: typeof rawFiles.html === 'string' && rawFiles.html ? rawFiles.html : null,
      css: typeof rawFiles.css === 'string' && rawFiles.css ? rawFiles.css : null,
      js: typeof rawFiles.js === 'string' && rawFiles.js ? rawFiles.js : null,
      other: typeof rawFiles.other === 'string' && rawFiles.other ? rawFiles.other : null,
      image: typeof rawFiles.image === 'string' && rawFiles.image ? rawFiles.image : null,
    },
    createdAt,
    updatedAt,
    isLegacy: false,
    legacyCode: null,
    legacyImageUrl: '',
    legacyImagePath: '',
  };
}

function serializeItemForIndex(item) {
  if (item.isLegacy) {
    return {
      id: item.id,
      type: item.type,
      title: item.title,
      category: item.category,
      tags: parseTagsInput(item.tags),
      imageUrl: item.legacyImageUrl || '',
      imagePath: item.legacyImagePath || '',
      html: item.legacyCode?.html || '',
      css: item.legacyCode?.css || '',
      js: item.legacyCode?.js || '',
      other: item.legacyCode?.other || '',
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  return {
    id: item.id,
    type: item.type,
    title: item.title,
    category: item.category,
    tags: parseTagsInput(item.tags),
    folderPath: item.folderPath,
    files: {
      html: item.files?.html || null,
      css: item.files?.css || null,
      js: item.files?.js || null,
      other: item.files?.other || null,
      image: item.files?.image || null,
    },
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

/* ============================================================================
   GitHub REST API Client
   ============================================================================ */

function buildGitHubHeaders(token, includeJsonBody = false) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (includeJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function encodeRepoPath(filePath) {
  return String(filePath || '')
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function parseGitHubError(response) {
  let apiMessage = '';
  try {
    const payload = await response.json();
    apiMessage = payload.message || '';
  } catch {
    apiMessage = response.statusText || 'Request failed';
  }

  if (response.status === 401) {
    return 'Authentication failed (401). Check that your Personal Access Token is valid and has not expired.';
  }
  if (response.status === 403) {
    return `Permission denied or rate limit exceeded (403). Ensure your Fine-Grained PAT grants "Contents: Read and write" access. (${apiMessage})`;
  }
  if (response.status === 404) {
    return `Repository, branch, or file not found (404). Verify username, repository name, and branch. (${apiMessage})`;
  }
  if (response.status === 409) {
    return 'Conflict detected (409). Files changed on GitHub since last sync. Please sync and try again.';
  }
  if (response.status === 422) {
    return `GitHub rejected the request (422): ${apiMessage || 'Verify branch name and file payload.'}`;
  }
  return `GitHub API error (${response.status}): ${apiMessage || 'Unexpected response.'}`;
}

async function checkIsEmptyRepo(owner, repo, token) {
  const branchesRes = await fetch(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/branches?per_page=1&_t=${Date.now()}`,
    {
      headers: buildGitHubHeaders(token),
      cache: 'no-store',
    }
  );
  if (!branchesRes.ok) return false;
  const list = await branchesRes.json();
  return Array.isArray(list) && list.length === 0;
}

async function testGitHubConnection(rawCfg) {
  const cfg = sanitizeRepoConfig(rawCfg);
  const owner = encodeURIComponent(cfg.owner);
  const repo = encodeURIComponent(cfg.repo);
  const branch = encodeURIComponent(cfg.branch);

  const repoRes = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}?_t=${Date.now()}`, {
    headers: buildGitHubHeaders(cfg.token),
    cache: 'no-store',
  });

  if (repoRes.status === 404) {
    throw new Error(
      `Repository "${cfg.owner}/${cfg.repo}" was not found (404). Check your Username and Repository Name — or if this is a private repository, add a Fine-Grained PAT with access to it.`
    );
  }

  if (!repoRes.ok) {
    throw new Error(await parseGitHubError(repoRes));
  }

  const repoData = await repoRes.json();

  const branchRes = await fetch(
    `${GITHUB_API_BASE}/repos/${owner}/${repo}/branches/${branch}?_t=${Date.now()}`,
    {
      headers: buildGitHubHeaders(cfg.token),
      cache: 'no-store',
    }
  );

  let isEmptyRepo = false;
  if (!branchRes.ok) {
    isEmptyRepo = repoData.size === 0 || (await checkIsEmptyRepo(owner, repo, cfg.token));
    if (!isEmptyRepo) {
      throw new Error(
        `Connected to "${repoData.full_name}", but branch "${cfg.branch}" was not found. Default branch is "${repoData.default_branch}".`
      );
    }
  }

  return {
    fullName: repoData.full_name,
    isPrivate: Boolean(repoData.private),
    canPush: Boolean(repoData.permissions?.push),
    defaultBranch: repoData.default_branch,
    isEmptyRepo,
    normalized: cfg,
  };
}

async function extractBase64FromContentPayload(payload, token) {
  if (typeof payload.content === 'string' && payload.content.length > 0) {
    return payload.content.replace(/\s/g, '');
  }
  if (payload.git_url) {
    const blobRes = await fetch(`${payload.git_url}?_t=${Date.now()}`, {
      headers: buildGitHubHeaders(token),
      cache: 'no-store',
    });
    if (!blobRes.ok) {
      throw new Error(await parseGitHubError(blobRes));
    }
    const blobData = await blobRes.json();
    return String(blobData.content || '').replace(/\s/g, '');
  }
  return '';
}

async function fetchGitHubFileRaw(repoPath, cfg = state.config) {
  const owner = encodeURIComponent(cfg.owner);
  const repo = encodeURIComponent(cfg.repo);
  const branch = encodeURIComponent(cfg.branch);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${encodeRepoPath(
    repoPath
  )}?ref=${branch}&_t=${Date.now()}`;

  const res = await fetch(url, {
    headers: buildGitHubHeaders(cfg.token),
    cache: 'no-store',
  });

  if (res.status === 404) {
    return null;
  }

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const payload = await res.json();
  const base64 = await extractBase64FromContentPayload(payload, cfg.token);
  return {
    sha: payload.sha || null,
    base64,
    name: payload.name || '',
    path: payload.path || repoPath,
  };
}

async function fetchGitHubTextFile(repoPath, cfg = state.config) {
  const file = await fetchGitHubFileRaw(repoPath, cfg);
  if (!file) return '';
  return decodeBase64UTF8(file.base64);
}

/**
 * Fetches root data.json and detects whether it is a v2 Manifest or legacy single-file store.
 */
async function fetchManifestFromGitHub(rawCfg = state.config) {
  const cfg = sanitizeRepoConfig(rawCfg);
  const owner = encodeURIComponent(cfg.owner);
  const repo = encodeURIComponent(cfg.repo);
  const branch = encodeURIComponent(cfg.branch);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${MANIFEST_FILE_PATH}?ref=${branch}&_t=${Date.now()}`;

  const res = await fetch(url, {
    headers: buildGitHubHeaders(cfg.token),
    cache: 'no-store',
  });

  if (res.status === 404) {
    let notFoundMessage = '';
    try {
      const errBody = await res.json();
      notFoundMessage = String(errBody.message || '');
    } catch {
      notFoundMessage = '';
    }

    if (notFoundMessage.toLowerCase().includes('repository is empty')) {
      return {
        manifest: createEmptyManifest(),
        sha: null,
        exists: false,
        isLegacy: false,
        legacyItemsByType: null,
        isEmptyRepo: true,
      };
    }

    const repoRes = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}?_t=${Date.now()}`, {
      headers: buildGitHubHeaders(cfg.token),
      cache: 'no-store',
    });

    if (repoRes.status === 404) {
      throw new Error(
        `Repository "${cfg.owner}/${cfg.repo}" was not found (404). Verify Username and Repository Name, and if the repo is private ensure your Fine-Grained PAT has access to it.`
      );
    }

    if (!repoRes.ok) {
      throw new Error(await parseGitHubError(repoRes));
    }

    const repoData = await repoRes.json();

    const branchRes = await fetch(
      `${GITHUB_API_BASE}/repos/${owner}/${repo}/branches/${branch}?_t=${Date.now()}`,
      {
        headers: buildGitHubHeaders(cfg.token),
        cache: 'no-store',
      }
    );

    if (branchRes.ok || repoData.size === 0 || (await checkIsEmptyRepo(owner, repo, cfg.token))) {
      return {
        manifest: createEmptyManifest(),
        sha: null,
        exists: false,
        isLegacy: false,
        legacyItemsByType: null,
        isEmptyRepo: !branchRes.ok,
      };
    }

    const suggestedBranch = repoData.default_branch || 'main';
    throw new Error(
      `Branch "${cfg.branch}" was not found in "${repoData.full_name}". Your repository's default branch is "${suggestedBranch}" — update Branch in Settings.`
    );
  }

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const payload = await res.json();
  const base64 = await extractBase64FromContentPayload(payload, cfg.token);
  const rawText = decodeBase64UTF8(base64);

  if (!rawText.trim()) {
    return {
      manifest: createEmptyManifest(),
      sha: payload.sha || null,
      exists: true,
      isLegacy: false,
      legacyItemsByType: null,
      isEmptyRepo: false,
    };
  }

  let json;
  try {
    json = JSON.parse(rawText);
  } catch (err) {
    throw new Error(`Could not parse data.json: ${err.message}`);
  }

  // Detect legacy single-file data.json (Array root, missing schemaVersion: 2, or contains items/sections array)
  const isLegacy =
    Array.isArray(json) ||
    !json ||
    typeof json !== 'object' ||
    json.schemaVersion !== MANIFEST_SCHEMA_VERSION ||
    Array.isArray(json.items) ||
    Array.isArray(json.sections);

  if (isLegacy) {
    const rawItems = Array.isArray(json)
      ? json
      : Array.isArray(json?.items)
        ? json.items
        : Array.isArray(json?.sections)
          ? json.sections
          : [];

    const legacyItemsByType = createEmptyTypeMap(() => []);
    rawItems.map(normalizeItem).forEach((item) => {
      legacyItemsByType[item.type].push(item);
    });

    const now = new Date().toISOString();
    const manifest = createEmptyManifest(now);
    manifest.customCategories = normalizeCustomCategories(json?.customCategories);
    INDEX_TYPE_KEYS.forEach((key) => {
      manifest.indexes[key].count = legacyItemsByType[key].length;
    });

    return {
      manifest,
      sha: payload.sha || null,
      exists: true,
      isLegacy: true,
      legacyItemsByType,
      isEmptyRepo: false,
    };
  }

  return {
    manifest: normalizeManifestObject(json),
    sha: payload.sha || null,
    exists: true,
    isLegacy: false,
    legacyItemsByType: null,
    isEmptyRepo: false,
  };
}

/**
 * Fetches a single type's sharded index JSON (e.g., sections/index.json or pages/index.json).
 * Gracefully treats 404 as an empty array [].
 */
async function fetchTypeIndexFromGitHub(type, rawCfg = state.config) {
  const typeKey = normalizeTypeKey(type);
  const indexPath = state.manifest.indexes?.[typeKey]?.path || INDEX_TYPES[typeKey].indexPath;
  const cfg = sanitizeRepoConfig(rawCfg);

  const file = await fetchGitHubFileRaw(indexPath, cfg);
  if (!file) {
    return { items: [], sha: null, exists: false };
  }

  const rawText = decodeBase64UTF8(file.base64);
  if (!rawText.trim()) {
    return { items: [], sha: file.sha, exists: true };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new Error(`Could not parse ${indexPath}: ${err.message}`);
  }

  const arr = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.items)
      ? parsed.items
      : [];

  return {
    items: arr.map((entry) => normalizeItem({ ...entry, type: entry.type || typeKey })),
    sha: file.sha,
    exists: true,
  };
}

async function listGitHubFolderFiles(folderPath, cfg = state.config) {
  if (!folderPath) return [];
  const owner = encodeURIComponent(cfg.owner);
  const repo = encodeURIComponent(cfg.repo);
  const branch = encodeURIComponent(cfg.branch);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${encodeRepoPath(
    folderPath
  )}?ref=${branch}&_t=${Date.now()}`;

  const res = await fetch(url, {
    headers: buildGitHubHeaders(cfg.token),
    cache: 'no-store',
  });

  if (res.status === 404) {
    return [];
  }

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const payload = await res.json();
  if (!Array.isArray(payload)) {
    return [];
  }
  return payload.filter((entry) => entry.type === 'file');
}

async function putGitHubBase64File(repoPath, base64Content, commitMessage, existingSha = null, cfg = state.config) {
  const owner = encodeURIComponent(cfg.owner);
  const repo = encodeURIComponent(cfg.repo);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${encodeRepoPath(repoPath)}`;

  const body = {
    message: commitMessage,
    content: base64Content,
    branch: cfg.branch || 'main',
  };

  if (existingSha) {
    body.sha = existingSha;
  }

  const res = await fetch(url, {
    method: 'PUT',
    headers: buildGitHubHeaders(cfg.token, true),
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const payload = await res.json();
  return payload.content?.sha || null;
}

async function deleteGitHubFile(repoPath, commitMessage, existingSha = null, cfg = state.config) {
  let sha = existingSha;
  if (!sha) {
    const meta = await fetchGitHubFileRaw(repoPath, cfg);
    if (!meta || !meta.sha) {
      return;
    }
    sha = meta.sha;
  }

  const owner = encodeURIComponent(cfg.owner);
  const repo = encodeURIComponent(cfg.repo);
  const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${encodeRepoPath(repoPath)}`;

  const res = await fetch(url, {
    method: 'DELETE',
    headers: buildGitHubHeaders(cfg.token, true),
    body: JSON.stringify({
      message: commitMessage,
      sha,
      branch: cfg.branch || 'main',
    }),
  });

  if (res.status === 404) {
    return;
  }

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }
}

async function deleteGitHubFolderContents(folderPath, commitPrefix, cfg = state.config) {
  const files = await listGitHubFolderFiles(folderPath, cfg);
  for (const file of files) {
    await deleteGitHubFile(file.path, `${commitPrefix}: remove ${file.name}`, file.sha, cfg);
  }
}

async function commitTypeIndexToGitHub(type, items, sha, commitMessage, cfg = state.config) {
  const typeKey = normalizeTypeKey(type);
  const indexPath = state.manifest.indexes?.[typeKey]?.path || INDEX_TYPES[typeKey].indexPath;
  const serialized = items.map(serializeItemForIndex);
  const base64 = encodeBase64UTF8(`${JSON.stringify(serialized, null, 2)}\n`);
  return putGitHubBase64File(indexPath, base64, commitMessage, sha, cfg);
}

async function commitManifestToGitHub(manifest, sha, commitMessage, cfg = state.config) {
  const cleanManifest = normalizeManifestObject(manifest);
  const base64 = encodeBase64UTF8(`${JSON.stringify(cleanManifest, null, 2)}\n`);
  return putGitHubBase64File(MANIFEST_FILE_PATH, base64, commitMessage, sha, cfg);
}

/* ============================================================================
   On-Demand Code Loading & Private Repo Image Blob/Object URL Caching
   ============================================================================ */

async function loadItemCodeOnDemand(item, { force = false } = {}) {
  if (item.isLegacy) {
    return {
      html: item.legacyCode?.html || '',
      css: item.legacyCode?.css || '',
      js: item.legacyCode?.js || '',
      other: item.legacyCode?.other || '',
    };
  }

  const key = getItemCacheKey(item);
  if (force) {
    state.codeCache.delete(key);
  } else if (state.codeCache.has(key)) {
    return state.codeCache.get(key);
  }

  if (state.codeInFlight.has(key)) {
    return state.codeInFlight.get(key);
  }

  const promise = (async () => {
    const result = { html: '', css: '', js: '', other: '' };
    const tasks = CODE_FILE_SLOTS.map(async (slot) => {
      const filename = item.files?.[slot.key];
      if (!filename || !item.folderPath) return;
      const repoPath = `${item.folderPath}/${filename}`;
      const text = await fetchGitHubTextFile(repoPath, state.config);
      result[slot.key] = typeof text === 'string' ? text : '';
    });

    await Promise.all(tasks);
    state.codeCache.set(key, result);
    return result;
  })();

  state.codeInFlight.set(key, promise);
  try {
    return await promise;
  } finally {
    state.codeInFlight.delete(key);
  }
}

/* ============================================================================
   Persistent IndexedDB Image Cache + Private-Repo Authenticated Image Loader
   ============================================================================ */

let imageDbPromise = null;

function getRepoImagePrefix(cfg = state.config) {
  return `${String(cfg.owner || '').toLowerCase()}/${String(cfg.repo || '').toLowerCase()}/${
    cfg.branch || 'main'
  }`;
}

function getItemImageVersionStamp(item) {
  return item?.updatedAt || item?.createdAt || 'v1';
}

function buildImageCacheKey(repoPath, versionStamp = 'v1', cfg = state.config) {
  return `${getRepoImagePrefix(cfg)}::${repoPath}::${versionStamp || 'v1'}`;
}

function openImageCacheDB() {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (imageDbPromise) {
    return imageDbPromise;
  }

  imageDbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(IMAGE_DB_NAME, IMAGE_DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(IMAGE_STORE_NAME)) {
          const store = db.createObjectStore(IMAGE_STORE_NAME, { keyPath: 'key' });
          store.createIndex('byRepoPrefix', 'repoPrefix', { unique: false });
          store.createIndex('byRepoPath', 'repoPathKey', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        imageDbPromise = null;
        resolve(null);
      };
      request.onblocked = () => resolve(null);
    } catch {
      imageDbPromise = null;
      resolve(null);
    }
  });

  return imageDbPromise;
}

async function idbGetImage(cacheKey) {
  const db = await openImageCacheDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, 'readonly');
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const req = store.get(cacheKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutImage(cacheKey, repoPath, blob, mime, cfg = state.config) {
  const db = await openImageCacheDB();
  if (!db || !blob) return;
  const repoPrefix = getRepoImagePrefix(cfg);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IMAGE_STORE_NAME);
      store.put({
        key: cacheKey,
        repoPrefix,
        repoPathKey: `${repoPrefix}::${repoPath}`,
        repoPath,
        blob,
        mime: mime || blob.type || getMimeFromPath(repoPath),
        cachedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteImagesByRepoPath(repoPath, cfg = state.config) {
  const db = await openImageCacheDB();
  if (!db || !repoPath) return;
  const repoPathKey = `${getRepoImagePrefix(cfg)}::${repoPath}`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const index = store.index('byRepoPath');
      const req = index.openCursor(IDBKeyRange.only(repoPathKey));
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbClearImagesForRepo(cfg = state.config) {
  const db = await openImageCacheDB();
  if (!db || !hasRepoConfig(cfg)) return;
  const repoPrefix = getRepoImagePrefix(cfg);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const index = store.index('byRepoPrefix');
      const req = index.openCursor(IDBKeyRange.only(repoPrefix));
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function storeImageInCaches(repoPath, versionStamp, blob, mime, cfg = state.config) {
  const cacheKey = buildImageCacheKey(repoPath, versionStamp, cfg);
  const existing = state.imageCache.get(cacheKey);
  if (existing?.objectUrl) {
    URL.revokeObjectURL(existing.objectUrl);
  }
  const objectUrl = URL.createObjectURL(blob);
  const entry = {
    objectUrl,
    blob,
    mime: mime || blob.type || getMimeFromPath(repoPath),
    repoPath,
    prefix: getRepoImagePrefix(cfg),
  };
  state.imageCache.set(cacheKey, entry);
  idbPutImage(cacheKey, repoPath, blob, entry.mime, cfg);
  return entry;
}

function invalidateImageCachePath(repoPath, cfg = state.config) {
  if (!repoPath) return;
  const pathPrefix = `${getRepoImagePrefix(cfg)}::${repoPath}::`;
  for (const [key, entry] of state.imageCache.entries()) {
    if (key.startsWith(pathPrefix)) {
      if (entry?.objectUrl) {
        URL.revokeObjectURL(entry.objectUrl);
      }
      state.imageCache.delete(key);
    }
  }
  for (const key of state.imageInFlight.keys()) {
    if (key.startsWith(pathPrefix)) {
      state.imageInFlight.delete(key);
    }
  }
  idbDeleteImagesByRepoPath(repoPath, cfg);
}

function getPublicRawUrl(repoPath, cfg = state.config) {
  const owner = encodeURIComponent(cfg.owner);
  const repo = encodeURIComponent(cfg.repo);
  const branch = encodeURIComponent(cfg.branch);
  return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${encodeRepoPath(repoPath)}`;
}

async function fetchImageEntryFromGitHub(repoPath, versionStamp = 'v1', cfg = state.config) {
  if (!repoPath || !hasRepoConfig(cfg)) return null;

  const cacheKey = buildImageCacheKey(repoPath, versionStamp, cfg);

  if (state.imageCache.has(cacheKey)) {
    return state.imageCache.get(cacheKey);
  }

  if (state.imageInFlight.has(cacheKey)) {
    return state.imageInFlight.get(cacheKey);
  }

  const promise = (async () => {
    try {
      // Layer 2: Persistent IndexedDB cache (zero GitHub API calls on reload)
      const cachedRecord = await idbGetImage(cacheKey);
      if (cachedRecord?.blob) {
        const mime = cachedRecord.mime || cachedRecord.blob.type || getMimeFromPath(repoPath);
        const objectUrl = URL.createObjectURL(cachedRecord.blob);
        const entry = {
          objectUrl,
          blob: cachedRecord.blob,
          mime,
          repoPath,
          prefix: getRepoImagePrefix(cfg),
        };
        state.imageCache.set(cacheKey, entry);
        return entry;
      }

      // Layer 3: Fetch from GitHub Contents API (authenticated with PAT for private repos)
      const mime = getMimeFromPath(repoPath);
      let blob = null;

      try {
        const file = await fetchGitHubFileRaw(repoPath, cfg);
        if (file?.base64) {
          blob = base64ToBlob(file.base64, mime);
        }
      } catch {
        blob = null;
      }

      // For public repos without a PAT, allow raw.githubusercontent.com fallback if API failed.
      // Never fall back to unauthenticated raw URLs when a PAT is configured (private repos).
      if (!blob && !cfg.token) {
        try {
          const rawRes = await fetch(getPublicRawUrl(repoPath, cfg), { cache: 'no-cache' });
          if (rawRes.ok) {
            blob = await rawRes.blob();
          }
        } catch {
          blob = null;
        }
      }

      if (!blob) return null;
      return storeImageInCaches(repoPath, versionStamp, blob, mime, cfg);
    } catch {
      return null;
    } finally {
      state.imageInFlight.delete(cacheKey);
    }
  })();

  state.imageInFlight.set(cacheKey, promise);
  return promise;
}

function getCachedItemImageUrlSync(item) {
  const repoPath = getItemImageRepoPath(item);
  if (repoPath) {
    const cacheKey = buildImageCacheKey(repoPath, getItemImageVersionStamp(item), state.config);
    return state.imageCache.get(cacheKey)?.objectUrl || '';
  }
  if (item.legacyImageUrl && isSafeImageUrl(item.legacyImageUrl)) {
    return item.legacyImageUrl;
  }
  return '';
}

async function resolveItemImageObjectUrl(item) {
  const repoPath = getItemImageRepoPath(item);

  if (repoPath) {
    const entry = await fetchImageEntryFromGitHub(
      repoPath,
      getItemImageVersionStamp(item),
      state.config
    );
    return entry?.objectUrl || '';
  }

  if (item.legacyImageUrl && isSafeImageUrl(item.legacyImageUrl)) {
    return item.legacyImageUrl;
  }

  return '';
}

/* ============================================================================
   UI Feedback: Sync Progress, Sync Status Indicator & Toast Notifications
   ============================================================================ */

function setSyncIndicator(active) {
  dom.syncProgressBar.classList.toggle('is-active', active);
  dom.refreshBtn.classList.toggle('is-spinning', active);
  dom.refreshBtn.disabled = active || !hasRepoConfig();
}

function renderSyncStatusBadge() {
  if (!hasRepoConfig() || state.syncStatus === 'idle') {
    dom.syncStatusBadge.hidden = true;
    return;
  }

  dom.syncStatusBadge.hidden = false;
  if (state.syncStatus === 'cached') {
    dom.syncStatusBadge.textContent = 'Cached';
    dom.syncStatusBadge.className = 'sync-status is-cached';
  } else if (state.syncStatus === 'syncing') {
    dom.syncStatusBadge.textContent = 'Syncing...';
    dom.syncStatusBadge.className = 'sync-status is-syncing';
  } else if (state.syncStatus === 'synced') {
    dom.syncStatusBadge.textContent = 'Synced';
    dom.syncStatusBadge.className = 'sync-status is-synced';
  } else if (state.syncStatus === 'error') {
    dom.syncStatusBadge.textContent = 'Sync error';
    dom.syncStatusBadge.className = 'sync-status';
  }
}

function showToast(title, message = '', variant = 'info', duration = 4200) {
  const toast = document.createElement('div');
  toast.className = `toast is-${variant}`;
  toast.setAttribute('role', 'status');

  const body = document.createElement('div');
  body.className = 'toast-body';

  const titleEl = document.createElement('div');
  titleEl.className = 'toast-title';
  titleEl.textContent = title;
  body.appendChild(titleEl);

  if (message) {
    const msgEl = document.createElement('div');
    msgEl.className = 'toast-message';
    msgEl.textContent = message;
    body.appendChild(msgEl);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Dismiss notification');
  closeBtn.textContent = '×';

  let removed = false;
  const dismiss = () => {
    if (removed) return;
    removed = true;
    toast.remove();
  };

  closeBtn.addEventListener('click', dismiss);

  toast.appendChild(body);
  toast.appendChild(closeBtn);
  dom.toastContainer.appendChild(toast);

  if (duration > 0) {
    window.setTimeout(dismiss, duration);
  }
}

function showErrorBanner(title, message) {
  dom.errorBannerTitle.textContent = title;
  dom.errorBannerMessage.textContent = message;
  dom.errorBanner.hidden = false;
}

function hideErrorBanner() {
  dom.errorBanner.hidden = true;
}

/* ============================================================================
   View-Based Lazy Loading + Instant Browser Cache + Smart Background Sync
   ============================================================================ */

function getRequiredTypesForView(view = state.activeView) {
  if (INDEX_TYPES[view]) {
    return [view];
  }
  return [...INDEX_TYPE_KEYS];
}

function isActiveViewLoading() {
  if (state.isManifestLoading) return true;
  const required = getRequiredTypesForView(state.activeView);
  return required.some((type) => state.loadingTypes.has(type) && !state.loadedTypes.has(type));
}

function hydrateFromBrowserCacheForView(view = state.activeView) {
  const cachedManifestEntry = readCachedManifest(state.config);
  if (!cachedManifestEntry) {
    return false;
  }

  state.manifest = normalizeManifestObject(cachedManifestEntry.manifest);
  state.isLegacyManifest = Boolean(cachedManifestEntry.isLegacyManifest);

  const required = getRequiredTypesForView(view);
  let hydratedAnyIndex = false;

  required.forEach((type) => {
    const cachedIdx = readCachedTypeIndex(type, state.config);
    if (cachedIdx) {
      state.itemsByType[type] = cachedIdx.items;
      state.indexSyncedTimestamps[type] = cachedIdx.manifestUpdatedAt;
      state.loadedTypes.add(type);
      hydratedAnyIndex = true;
    }
  });

  if (hydratedAnyIndex || getManifestTotalCount() === 0) {
    state.syncStatus = 'cached';
    return true;
  }
  return false;
}

/**
 * Lazy-loads only the sharded index file(s) needed by `view`:
 * - Sections -> ONLY sections/index.json
 * - Pages    -> ONLY pages/index.json
 * - All Items -> Promise.all for any unloaded/stale indexes
 */
async function ensureViewIndexesLoaded(view = state.activeView, { force = false } = {}) {
  if (!hasRepoConfig()) return;
  if (state.isLegacyManifest && !force) return;

  const requiredTypes = getRequiredTypesForView(view);
  const typesToFetch = [];

  for (const type of requiredTypes) {
    const manifestIdxMeta = state.manifest.indexes?.[type];
    const manifestUpdatedAt = manifestIdxMeta?.updatedAt || null;
    const manifestCount = manifestIdxMeta?.count ?? 0;

    if (force) {
      typesToFetch.push(type);
      continue;
    }

    // Try hydrating from localStorage cache first if not in memory yet
    if (!state.loadedTypes.has(type)) {
      const cachedIdx = readCachedTypeIndex(type, state.config);
      if (cachedIdx) {
        state.itemsByType[type] = cachedIdx.items;
        state.indexSyncedTimestamps[type] = cachedIdx.manifestUpdatedAt;
        state.loadedTypes.add(type);
      }
    }

    const isLoaded = state.loadedTypes.has(type);
    const syncedAt = state.indexSyncedTimestamps[type];
    const isTimestampStale = Boolean(manifestUpdatedAt && syncedAt !== manifestUpdatedAt);
    const isCountMismatch = state.itemsByType[type].length !== manifestCount;

    if (!isLoaded || isTimestampStale || isCountMismatch) {
      typesToFetch.push(type);
    }
  }

  if (typesToFetch.length === 0) {
    return;
  }

  typesToFetch.forEach((t) => state.loadingTypes.add(t));
  setSyncIndicator(true);
  renderAll();

  try {
    const results = await Promise.all(
      typesToFetch.map(async (type) => {
        const res = await fetchTypeIndexFromGitHub(type, state.config);
        return { type, ...res };
      })
    );

    results.forEach(({ type, items, sha }) => {
      state.itemsByType[type] = items;
      state.indexShas[type] = sha;
      state.loadedTypes.add(type);
      const manifestUpdatedAt = state.manifest.indexes?.[type]?.updatedAt || new Date().toISOString();
      state.indexSyncedTimestamps[type] = manifestUpdatedAt;
      if (state.manifest.indexes?.[type]) {
        state.manifest.indexes[type].count = items.length;
      }
      writeCachedTypeIndex(type, items, manifestUpdatedAt, state.config);
    });
  } finally {
    typesToFetch.forEach((t) => state.loadingTypes.delete(t));
    setSyncIndicator(false);
    renderAll();
  }
}

/**
 * Primary startup & sync entry point:
 * - On normal load: renders immediately from namespaced browser cache (zero delay),
 *   then checks data.json in background and only re-fetches indexes whose updatedAt changed.
 * - On manual Sync (`force: true`): bypasses cache, clears code/image caches, pulls fresh data.
 */
async function loadLibrary({ force = false, silent = false } = {}) {
  updateSidebarRepoStatus();

  if (!hasRepoConfig()) {
    resetInMemoryLibraryState();
    hideErrorBanner();
    renderAll();
    return;
  }

  hideErrorBanner();

  if (force) {
    await idbClearImagesForRepo(state.config);
    clearSessionCaches();
    // Invalidate cached index timestamps for unloaded types so switching views later pulls fresh data
    const activeTypes = new Set(getRequiredTypesForView(state.activeView));
    INDEX_TYPE_KEYS.forEach((type) => {
      if (!activeTypes.has(type)) {
        state.loadedTypes.delete(type);
        state.indexSyncedTimestamps[type] = null;
        try {
          localStorage.removeItem(getIndexCacheKey(type, state.config));
        } catch {
          // Ignore
        }
      }
    });
  }

  // Zero-delay startup hydration from browser cache
  const hadWarmCache = !force && hydrateFromBrowserCacheForView(state.activeView);
  if (hadWarmCache) {
    renderAll();
  } else {
    state.isManifestLoading = true;
    state.syncStatus = 'syncing';
    renderAll();
  }

  setSyncIndicator(true);
  if (hadWarmCache) {
    state.syncStatus = 'syncing';
    renderSyncStatusBadge();
  }

  try {
    const manifestResult = await fetchManifestFromGitHub(state.config);
    state.manifest = manifestResult.manifest;
    state.manifestSha = manifestResult.sha;
    state.isLegacyManifest = manifestResult.isLegacy;
    state.isManifestLoading = false;

    writeCachedManifest(state.manifest, state.isLegacyManifest, state.config);

    if (manifestResult.isLegacy && manifestResult.legacyItemsByType) {
      INDEX_TYPE_KEYS.forEach((type) => {
        const items = manifestResult.legacyItemsByType[type] || [];
        state.itemsByType[type] = items;
        state.loadedTypes.add(type);
        state.indexSyncedTimestamps[type] = state.manifest.updatedAt;
        writeCachedTypeIndex(type, items, state.manifest.updatedAt, state.config);
      });
    } else {
      // Lazy-load ONLY the index(es) needed by the currently active view
      await ensureViewIndexesLoaded(state.activeView, { force });
    }

    state.syncStatus = 'synced';
    if (!silent) {
      const total = getManifestTotalCount();
      showToast(
        'Library synced',
        manifestResult.exists
          ? `Synced ${total} ${total === 1 ? 'item' : 'items'} with GitHub.`
          : 'Connected to repository. Add your first section or page to initialize data.json.',
        'success',
        2800
      );
    }
  } catch (err) {
    state.isManifestLoading = false;
    state.syncStatus = hadWarmCache ? 'cached' : 'error';
    showErrorBanner('GitHub sync failed', err.message);
    if (!silent || !hadWarmCache) {
      showToast('Sync failed', err.message, 'error', 6000);
    }
  } finally {
    setSyncIndicator(false);
    renderAll();
  }
}

/* ============================================================================
   One-Click Legacy Migration (Single-File data.json -> v2 Manifest + Shards)
   ============================================================================ */

async function handleMigrateLegacyLibrary() {
  if (state.isMigrating || state.isSaving) return;
  if (!ensureWriteAccessOrPrompt()) return;

  const spinner = dom.migrateNowBtn.querySelector('.btn-spinner');
  const setMigrateProgress = (active, text) => {
    state.isMigrating = active;
    dom.migrateNowBtn.disabled = active;
    if (spinner) spinner.hidden = !active;
    if (text) dom.migrateNowBtnLabel.textContent = text;
    setSyncIndicator(active);
  };

  try {
    setMigrateProgress(true, 'Reading legacy data.json...');
    const latest = await fetchManifestFromGitHub(state.config);

    if (!latest.isLegacy) {
      state.isLegacyManifest = false;
      state.manifest = latest.manifest;
      state.manifestSha = latest.sha;
      renderAll();
      showToast('Already migrated', 'Your repository is already using the v2 Manifest format.', 'info');
      return;
    }

    const nowIso = new Date().toISOString();
    const newManifest = createEmptyManifest(nowIso);
    newManifest.customCategories = normalizeCustomCategories(latest.manifest.customCategories);

    for (const type of INDEX_TYPE_KEYS) {
      const typeDef = INDEX_TYPES[type];
      setMigrateProgress(true, `Creating ${typeDef.indexPath}...`);

      const legacyItems = latest.legacyItemsByType?.[type] || [];
      // Merge safely if a shard file already existed
      const existingShard = await fetchTypeIndexFromGitHub(type, state.config);
      const existingById = new Map(existingShard.items.map((it) => [it.id, it]));
      legacyItems.forEach((it) => existingById.set(it.id, it));
      const mergedItems = Array.from(existingById.values());

      const shardSha = await commitTypeIndexToGitHub(
        type,
        mergedItems,
        existingShard.sha,
        `Migrate ${typeDef.pluralLabel.toLowerCase()} to ${typeDef.indexPath}`,
        state.config
      );

      state.itemsByType[type] = mergedItems;
      state.indexShas[type] = shardSha;
      state.loadedTypes.add(type);
      state.indexSyncedTimestamps[type] = nowIso;

      newManifest.indexes[type] = {
        path: typeDef.indexPath,
        count: mergedItems.length,
        updatedAt: nowIso,
      };

      writeCachedTypeIndex(type, mergedItems, nowIso, state.config);
    }

    setMigrateProgress(true, 'Updating data.json...');
    const freshManifestMeta = await fetchGitHubFileRaw(MANIFEST_FILE_PATH, state.config);
    const newManifestSha = await commitManifestToGitHub(
      newManifest,
      freshManifestMeta?.sha || latest.sha,
      'Upgrade data.json to v2 sharded manifest',
      state.config
    );

    state.manifest = newManifest;
    state.manifestSha = newManifestSha;
    state.isLegacyManifest = false;
    state.syncStatus = 'synced';
    writeCachedManifest(newManifest, false, state.config);

    renderAll();
    showToast(
      'Migration complete',
      'Split data.json into sections/index.json and pages/index.json with v2 manifest.',
      'success',
      5000
    );
  } catch (err) {
    showToast('Migration failed', err.message, 'error', 6500);
  } finally {
    setMigrateProgress(false, 'Migrate Now');
  }
}

/* ============================================================================
   Combined Filtering (View, Category, Search, Tag, Sort)
   ============================================================================ */

function getManifestTypeCount(type) {
  if (state.loadedTypes.has(type)) {
    return state.itemsByType[type].length;
  }
  return state.manifest.indexes?.[type]?.count || 0;
}

function getManifestTotalCount() {
  return INDEX_TYPE_KEYS.reduce((sum, type) => sum + getManifestTypeCount(type), 0);
}

function getItemsForActiveView() {
  if (INDEX_TYPES[state.activeView]) {
    return state.itemsByType[state.activeView] || [];
  }
  return getAllLoadedItems();
}

function getCategoryCountsForActiveView() {
  const viewItems = getItemsForActiveView();
  const counts = new Map();

  viewItems.forEach((item) => {
    const cat = normalizeCategoryName(item.category);
    counts.set(cat, (counts.get(cat) || 0) + 1);
  });

  return Array.from(counts.entries()).sort((a, b) => {
    if (a[0] === DEFAULT_CATEGORY) return -1;
    if (b[0] === DEFAULT_CATEGORY) return 1;
    return a[0].localeCompare(b[0]);
  });
}

function getTagCountsForActiveScope() {
  const viewItems = getItemsForActiveView();
  const scoped =
    state.activeCategory === 'all'
      ? viewItems
      : viewItems.filter((it) => normalizeCategoryName(it.category) === state.activeCategory);

  const counts = new Map();
  scoped.forEach((item) => {
    item.tags.forEach((tag) => {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    });
  });

  return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
}

function getFilteredItems() {
  const query = state.searchQuery.trim().toLowerCase();
  const viewItems = getItemsForActiveView();

  const filtered = viewItems.filter((item) => {
    if (
      state.activeCategory !== 'all' &&
      normalizeCategoryName(item.category) !== state.activeCategory
    ) {
      return false;
    }
    if (state.activeTag && !item.tags.includes(state.activeTag)) {
      return false;
    }
    if (query) {
      return item.title.toLowerCase().includes(query);
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (state.sortBy === 'title') {
      return a.title.localeCompare(b.title);
    }
    const timeA = new Date(a.createdAt).getTime() || 0;
    const timeB = new Date(b.createdAt).getTime() || 0;
    return state.sortBy === 'oldest' ? timeA - timeB : timeB - timeA;
  });

  return filtered;
}

/* ============================================================================
   Rendering Functions
   ============================================================================ */

function updateSidebarRepoStatus() {
  if (!hasRepoConfig()) {
    dom.sidebarRepoName.textContent = 'Not configured';
    dom.sidebarRepoMeta.textContent = 'Connect a GitHub repo to sync';
    dom.sidebarRepoMeta.className = 'repo-card-meta';
    dom.sidebarConfigBtn.textContent = 'Configure Connection';
    dom.refreshBtn.disabled = true;
    return;
  }

  dom.sidebarRepoName.textContent = `${state.config.owner}/${state.config.repo}`;
  const syncLabel =
    state.syncStatus === 'cached'
      ? 'Cached'
      : state.syncStatus === 'synced'
        ? 'Synced'
        : state.syncStatus === 'syncing'
          ? 'Syncing'
          : '';
  const suffix = syncLabel ? ` · ${syncLabel}` : '';

  if (state.config.token) {
    dom.sidebarRepoMeta.textContent = `Branch: ${state.config.branch}${suffix}`;
    dom.sidebarRepoMeta.className = 'repo-card-meta is-connected';
  } else {
    dom.sidebarRepoMeta.textContent = `Branch: ${state.config.branch} · Read-only`;
    dom.sidebarRepoMeta.className = 'repo-card-meta is-readonly';
  }
  dom.sidebarConfigBtn.textContent = 'Edit Settings';
  dom.refreshBtn.disabled = state.isManifestLoading || state.loadingTypes.size > 0;
}

function renderSidebarNavCounts() {
  const sectionsCount = getManifestTypeCount('section');
  const pagesCount = getManifestTypeCount('page');
  const totalCount = getManifestTotalCount();

  dom.countAllItems.textContent = String(totalCount);
  dom.countSections.textContent = String(sectionsCount);
  dom.countPages.textContent = String(pagesCount);

  dom.navAllItemsBtn.classList.toggle('is-active', state.activeView === 'all');
  dom.navSectionsBtn.classList.toggle('is-active', state.activeView === 'section');
  dom.navPagesBtn.classList.toggle('is-active', state.activeView === 'page');

  const viewTitleMap = {
    all: 'All Items',
    section: 'Sections',
    page: 'Pages',
  };
  const baseLabel = viewTitleMap[state.activeView] || 'All Items';
  const contextParts = [baseLabel];
  if (state.activeCategory !== 'all') {
    contextParts.push(state.activeCategory);
  }
  if (state.activeTag) {
    contextParts.push(`#${state.activeTag}`);
  }
  dom.topbarContextLabel.textContent = contextParts.join(' / ');
  dom.workspaceTitle.textContent =
    state.activeView === 'section'
      ? 'UI Sections'
      : state.activeView === 'page'
        ? 'Full Pages'
        : 'Code Library';
}

function renderCategoryFilterDropdown() {
  const viewItems = getItemsForActiveView();
  const categoryCounts = getCategoryCountsForActiveView();

  if (
    state.activeCategory !== 'all' &&
    !categoryCounts.some(([cat]) => cat === state.activeCategory)
  ) {
    state.activeCategory = 'all';
  }

  dom.categoryFilterSelect.textContent = '';

  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = `All Categories (${viewItems.length})`;
  dom.categoryFilterSelect.appendChild(allOpt);

  categoryCounts.forEach(([category, count]) => {
    const opt = document.createElement('option');
    opt.value = category;
    opt.textContent = `${category} (${count})`;
    dom.categoryFilterSelect.appendChild(opt);
  });

  dom.categoryFilterSelect.value = state.activeCategory;
}

function renderTagFilters() {
  const tagCounts = getTagCountsForActiveScope();

  if (state.activeTag && !tagCounts.some(([tag]) => tag === state.activeTag)) {
    state.activeTag = null;
  }

  dom.clearTagFilterBtn.hidden = !state.activeTag;

  dom.sidebarTagList.textContent = '';
  if (tagCounts.length === 0) {
    const emptyHint = document.createElement('p');
    emptyHint.className = 'sidebar-empty-hint';
    emptyHint.textContent = 'Tags from your saved items will appear here.';
    dom.sidebarTagList.appendChild(emptyHint);
  } else {
    tagCounts.forEach(([tag, count]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sidebar-tag-btn${state.activeTag === tag ? ' is-active' : ''}`;
      btn.setAttribute('aria-pressed', String(state.activeTag === tag));

      const nameSpan = document.createElement('span');
      nameSpan.className = 'sidebar-tag-name';
      nameSpan.textContent = tag;

      const countSpan = document.createElement('span');
      countSpan.className = 'sidebar-tag-count tabular-nums';
      countSpan.textContent = String(count);

      btn.appendChild(nameSpan);
      btn.appendChild(countSpan);
      btn.addEventListener('click', () => toggleTagFilter(tag));
      dom.sidebarTagList.appendChild(btn);
    });
  }

  dom.tagFilterBar.textContent = '';
  if (tagCounts.length === 0) {
    dom.tagFilterBar.hidden = true;
    return;
  }

  dom.tagFilterBar.hidden = false;

  const scopeCount = getItemsForActiveView().filter((it) =>
    state.activeCategory === 'all'
      ? true
      : normalizeCategoryName(it.category) === state.activeCategory
  ).length;

  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = `filter-tab${!state.activeTag ? ' is-active' : ''}`;
  allBtn.setAttribute('aria-pressed', String(!state.activeTag));
  allBtn.textContent = `All Tags (${scopeCount})`;
  allBtn.addEventListener('click', () => {
    state.activeTag = null;
    renderAll();
  });
  dom.tagFilterBar.appendChild(allBtn);

  tagCounts.forEach(([tag, count]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-tab${state.activeTag === tag ? ' is-active' : ''}`;
    btn.setAttribute('aria-pressed', String(state.activeTag === tag));
    btn.textContent = `${tag} (${count})`;
    btn.addEventListener('click', () => toggleTagFilter(tag));
    dom.tagFilterBar.appendChild(btn);
  });
}

function getItemFileBadges(item) {
  const langs = [];
  if (item.files?.html) langs.push('HTML');
  if (item.files?.css) langs.push('CSS');
  if (item.files?.js) langs.push('JS');
  if (item.files?.other) langs.push('Notes');
  return langs;
}

function createCardFallbackPreview(item) {
  if (item.isLegacy && item.legacyCode) {
    const source =
      item.legacyCode.html.trim() ||
      item.legacyCode.css.trim() ||
      item.legacyCode.js.trim() ||
      item.legacyCode.other.trim();
    if (source) {
      const pre = document.createElement('pre');
      pre.className = 'card-code-excerpt';
      pre.textContent = source.split(/\r\n|\r|\n/).slice(0, 7).join('\n');
      return pre;
    }
  }

  const wrap = document.createElement('div');
  wrap.className = 'card-fallback-preview';

  const top = document.createElement('div');
  top.className = 'card-fallback-top';
  top.textContent = item.type === 'page' ? 'Full Page Template' : 'UI Section Block';

  const filesRow = document.createElement('div');
  filesRow.className = 'card-fallback-files';

  const activeFiles = CODE_FILE_SLOTS.filter((slot) => Boolean(item.files?.[slot.key]));
  if (activeFiles.length > 0) {
    activeFiles.forEach((slot) => {
      const fileChip = document.createElement('span');
      fileChip.className = 'card-fallback-file';
      fileChip.textContent = item.files[slot.key];
      filesRow.appendChild(fileChip);
    });
  } else {
    const emptyChip = document.createElement('span');
    emptyChip.className = 'card-fallback-file';
    emptyChip.textContent = 'No code files';
    filesRow.appendChild(emptyChip);
  }

  const pathEl = document.createElement('div');
  pathEl.className = 'card-fallback-path';
  pathEl.textContent = item.folderPath ? `${item.folderPath}/` : 'Legacy inline item';

  wrap.appendChild(top);
  wrap.appendChild(filesRow);
  wrap.appendChild(pathEl);
  return wrap;
}

const cardLazyLoaderMap = new WeakMap();

const cardImageObserver =
  typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver(
        (entries, observer) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const loadCallback = cardLazyLoaderMap.get(entry.target);
            observer.unobserve(entry.target);
            if (loadCallback) {
              cardLazyLoaderMap.delete(entry.target);
              loadCallback();
            }
          });
        },
        { root: null, rootMargin: '200px 0px', threshold: 0.01 }
      )
    : null;

function createCardMediaBadges(item) {
  const langs = getItemFileBadges(item);
  if (langs.length === 0) return null;

  const wrap = document.createElement('div');
  wrap.className = 'card-media-badges';
  wrap.setAttribute('aria-hidden', 'true');

  langs.forEach((lang) => {
    const pill = document.createElement('span');
    pill.className = 'card-media-badge';
    pill.textContent = lang;
    wrap.appendChild(pill);
  });

  return wrap;
}

function mountCardThumbnailImage(previewBtn, item, resolvedUrl) {
  if (!previewBtn.isConnected) return;

  const img = document.createElement('img');
  img.className = 'card-thumb-img';
  img.alt = `${item.title} preview`;
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';

  img.addEventListener('load', () => {
    if (!previewBtn.isConnected) return;
    if (
      img.naturalWidth > 0 &&
      img.naturalHeight / img.naturalWidth > TALL_ASPECT_THRESHOLD
    ) {
      img.classList.add('is-tall');
    }
    img.classList.add('is-loaded');
    const skeleton = previewBtn.querySelector('.card-media-skeleton');
    if (skeleton) skeleton.remove();
  });

  img.addEventListener('error', () => {
    if (!previewBtn.isConnected) return;
    img.remove();
    const skeleton = previewBtn.querySelector('.card-media-skeleton');
    if (skeleton) skeleton.remove();
    const badges = previewBtn.querySelector('.card-media-badges');
    if (badges) badges.remove();
    if (!previewBtn.querySelector('.card-fallback-preview, .card-code-excerpt')) {
      previewBtn.appendChild(createCardFallbackPreview(item));
    }
  });

  // Append directly to the live preview trigger (no detached loading="lazy" bug)
  const badgesEl = previewBtn.querySelector('.card-media-badges');
  if (badgesEl) {
    previewBtn.insertBefore(img, badgesEl);
  } else {
    previewBtn.appendChild(img);
  }

  img.src = resolvedUrl;
}

function buildItemCard(item) {
  const isPage = item.type === 'page';
  const card = document.createElement('article');
  card.className = `section-card${isPage ? ' section-card--page' : ''}`;

  const previewBtn = document.createElement('button');
  previewBtn.type = 'button';
  previewBtn.className = 'card-preview-trigger';
  previewBtn.setAttribute('aria-label', `View code for ${item.title}`);
  previewBtn.addEventListener('click', () => openViewerModal(item.id));

  const hasImage = Boolean(getItemImageRepoPath(item) || item.legacyImageUrl);
  if (hasImage) {
    const mediaBadges = createCardMediaBadges(item);
    const syncCachedUrl = getCachedItemImageUrlSync(item);

    if (syncCachedUrl) {
      if (mediaBadges) previewBtn.appendChild(mediaBadges);
      // Defer mount until node is connected via fragment insertion so load fires reliably
      queueMicrotask(() => {
        if (previewBtn.isConnected) {
          mountCardThumbnailImage(previewBtn, item, syncCachedUrl);
        }
      });
    } else {
      const skeleton = document.createElement('div');
      skeleton.className = 'card-media-skeleton';
      skeleton.setAttribute('aria-hidden', 'true');
      previewBtn.appendChild(skeleton);
      if (mediaBadges) previewBtn.appendChild(mediaBadges);

      const startLazyLoad = () => {
        resolveItemImageObjectUrl(item).then((resolvedUrl) => {
          if (!previewBtn.isConnected) return;
          if (!resolvedUrl) {
            const sk = previewBtn.querySelector('.card-media-skeleton');
            if (sk) sk.remove();
            const bd = previewBtn.querySelector('.card-media-badges');
            if (bd) bd.remove();
            previewBtn.appendChild(createCardFallbackPreview(item));
            return;
          }
          mountCardThumbnailImage(previewBtn, item, resolvedUrl);
        });
      };

      if (cardImageObserver) {
        cardLazyLoaderMap.set(previewBtn, startLazyLoad);
        cardImageObserver.observe(previewBtn);
      } else {
        startLazyLoad();
      }
    }
  } else {
    previewBtn.appendChild(createCardFallbackPreview(item));
  }

  const body = document.createElement('div');
  body.className = 'card-body';

  const badgesRow = document.createElement('div');
  badgesRow.className = 'card-badges-row';

  const typeBadge = document.createElement('span');
  typeBadge.className = `item-badge ${isPage ? 'item-badge-page' : 'item-badge-section'}`;
  typeBadge.textContent = INDEX_TYPES[item.type]?.label || 'Section';
  badgesRow.appendChild(typeBadge);

  const catBadge = document.createElement('span');
  catBadge.className = 'item-badge item-badge-category';
  catBadge.textContent = normalizeCategoryName(item.category);
  badgesRow.appendChild(catBadge);

  body.appendChild(badgesRow);

  const titleBtn = document.createElement('button');
  titleBtn.type = 'button';
  titleBtn.className = 'card-title-btn';
  titleBtn.textContent = item.title;
  titleBtn.addEventListener('click', () => openViewerModal(item.id));
  body.appendChild(titleBtn);

  const metaLine = document.createElement('div');
  metaLine.className = 'card-meta-line';

  const langs = getItemFileBadges(item);
  if (langs.length > 0) {
    const langsSpan = document.createElement('span');
    langsSpan.className = 'card-meta-langs';
    langsSpan.textContent = langs.join(' / ');
    metaLine.appendChild(langsSpan);

    const sep = document.createElement('span');
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';
    metaLine.appendChild(sep);
  }

  const dateSpan = document.createElement('span');
  dateSpan.className = 'tabular-nums';
  dateSpan.textContent = formatDate(item.createdAt);
  metaLine.appendChild(dateSpan);
  body.appendChild(metaLine);

  if (item.tags.length > 0) {
    const tagsLine = document.createElement('div');
    tagsLine.className = 'card-tags-line';

    item.tags.forEach((tag, index) => {
      if (index > 0) {
        const sep = document.createElement('span');
        sep.className = 'card-tag-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '·';
        tagsLine.appendChild(sep);
      }

      const tagLink = document.createElement('button');
      tagLink.type = 'button';
      tagLink.className = 'card-tag-link';
      tagLink.textContent = tag;
      tagLink.addEventListener('click', () => toggleTagFilter(tag));
      tagsLine.appendChild(tagLink);
    });

    body.appendChild(tagsLine);
  }

  const footer = document.createElement('div');
  footer.className = 'card-footer';

  const viewBtn = document.createElement('button');
  viewBtn.type = 'button';
  viewBtn.className = 'card-action-link card-action-primary';
  viewBtn.textContent = 'View Code';
  viewBtn.addEventListener('click', () => openViewerModal(item.id));

  const rightActions = document.createElement('div');
  rightActions.className = 'card-footer-actions';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'card-action-link';
  editBtn.textContent = 'Edit';
  editBtn.addEventListener('click', () => openEditItemModal(item.id));

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'card-action-link card-action-danger';
  deleteBtn.textContent = 'Delete';
  deleteBtn.addEventListener('click', () => openDeleteModal(item.id));

  rightActions.appendChild(editBtn);
  rightActions.appendChild(deleteBtn);

  footer.appendChild(viewBtn);
  footer.appendChild(rightActions);

  card.appendChild(previewBtn);
  card.appendChild(body);
  card.appendChild(footer);

  return card;
}

function renderAll() {
  updateSidebarRepoStatus();
  renderSyncStatusBadge();
  renderCategoryFilterDropdown();
  renderTagFilters();
  renderSidebarNavCounts();
  dom.clearSearchBtn.hidden = state.searchQuery.length === 0;
  dom.migrationBanner.hidden = !hasRepoConfig() || !state.isLegacyManifest;

  if (!hasRepoConfig()) {
    cardImageObserver?.disconnect();
    dom.setupState.hidden = false;
    dom.emptyLibraryState.hidden = true;
    dom.loadingGrid.hidden = true;
    dom.sectionsGrid.hidden = true;
    dom.resultsCountText.textContent = 'Not connected';
    return;
  }

  dom.setupState.hidden = true;

  if (isActiveViewLoading()) {
    cardImageObserver?.disconnect();
    dom.loadingGrid.hidden = false;
    dom.emptyLibraryState.hidden = true;
    dom.sectionsGrid.hidden = true;
    dom.resultsCountText.textContent = 'Loading...';
    return;
  }

  dom.loadingGrid.hidden = true;

  const filtered = getFilteredItems();
  const totalInView = getItemsForActiveView().length;
  const totalAll = getManifestTotalCount();
  const hasActiveFilter = Boolean(
    state.searchQuery.trim() || state.activeCategory !== 'all' || state.activeTag
  );

  if (hasActiveFilter) {
    dom.resultsCountText.textContent = `${filtered.length} of ${totalInView} ${
      totalInView === 1 ? 'item' : 'items'
    }`;
  } else {
    dom.resultsCountText.textContent = `${totalInView} ${totalInView === 1 ? 'item' : 'items'}`;
  }

  if (filtered.length === 0) {
    cardImageObserver?.disconnect();
    dom.sectionsGrid.hidden = true;
    dom.emptyLibraryState.hidden = false;

    if (totalAll === 0) {
      dom.emptyStateTitle.textContent = 'Your code library is empty';
      dom.emptyStateDesc.textContent =
        'Add your first section or page to create its folder, type index, and v2 manifest on GitHub.';
      dom.emptyPrimaryActionBtn.textContent = 'Add First Item';
      dom.emptyPrimaryActionBtn.hidden = false;
      dom.emptyResetFiltersBtn.hidden = true;
    } else if (totalInView === 0) {
      const label = state.activeView === 'page' ? 'pages' : 'sections';
      dom.emptyStateTitle.textContent = `No ${label} saved yet`;
      dom.emptyStateDesc.textContent = `Add a new ${
        state.activeView === 'page' ? 'Page' : 'Section'
      } to store it under ${
        state.activeView === 'page' ? 'pages/index.json' : 'sections/index.json'
      }.`;
      dom.emptyPrimaryActionBtn.textContent =
        state.activeView === 'page' ? 'Add First Page' : 'Add First Section';
      dom.emptyPrimaryActionBtn.hidden = false;
      dom.emptyResetFiltersBtn.hidden = true;
    } else {
      dom.emptyStateTitle.textContent = 'No matching items found';
      dom.emptyStateDesc.textContent =
        'Try adjusting your search query, category filter, or active tag.';
      dom.emptyPrimaryActionBtn.hidden = true;
      dom.emptyResetFiltersBtn.hidden = false;
    }
    return;
  }

  dom.emptyLibraryState.hidden = true;
  dom.sectionsGrid.hidden = false;
  cardImageObserver?.disconnect();
  dom.sectionsGrid.textContent = '';

  const fragment = document.createDocumentFragment();
  filtered.forEach((item) => {
    fragment.appendChild(buildItemCard(item));
  });
  dom.sectionsGrid.appendChild(fragment);
}

async function setActiveView(view) {
  state.activeView = view;
  state.activeCategory = 'all';
  state.activeTag = null;
  try {
    sessionStorage.setItem(VIEW_STORAGE_KEY, view);
  } catch {
    // Ignore storage errors
  }
  closeMobileSidebar();
  renderAll();

  if (hasRepoConfig() && !state.isLegacyManifest) {
    try {
      await ensureViewIndexesLoaded(view);
    } catch (err) {
      showErrorBanner('Failed to load view index', err.message);
      showToast('Load failed', err.message, 'error', 5500);
    }
  }
}

function toggleTagFilter(tag) {
  state.activeTag = state.activeTag === tag ? null : tag;
  closeMobileSidebar();
  renderAll();
}

function resetFilters() {
  state.searchQuery = '';
  state.activeCategory = 'all';
  state.activeTag = null;
  dom.searchInput.value = '';
  renderAll();
}

/* ============================================================================
   Modal Helpers & Mobile Sidebar
   ============================================================================ */

function openModal(modalEl) {
  modalEl.hidden = false;
  document.body.classList.add('modal-open');
}

function closeModal(modalEl) {
  modalEl.hidden = true;
  const anyOpen = Array.from(
    document.querySelectorAll('.modal-overlay, .lightbox-overlay')
  ).some((overlay) => !overlay.hidden);
  if (!anyOpen) {
    document.body.classList.remove('modal-open');
  }
}

function closeAllModals() {
  document.querySelectorAll('.modal-overlay, .lightbox-overlay').forEach((overlay) => {
    overlay.hidden = true;
  });
  if (dom.lightboxImage) {
    dom.lightboxImage.src = '';
  }
  document.body.classList.remove('modal-open');
}

function openMobileSidebar() {
  dom.sidebar.classList.add('is-open');
  dom.sidebarBackdrop.hidden = false;
}

function closeMobileSidebar() {
  dom.sidebar.classList.remove('is-open');
  dom.sidebarBackdrop.hidden = true;
}

/* ============================================================================
   GitHub Settings Modal Logic
   ============================================================================ */

function openSettingsModal() {
  closeMobileSidebar();
  dom.ghOwner.value = state.config.owner;
  dom.ghRepo.value = state.config.repo;
  dom.ghBranch.value = state.config.branch || 'main';
  dom.ghToken.value = state.config.token;
  dom.ghToken.type = 'password';
  dom.toggleTokenVisibilityBtn.textContent = 'Show';
  dom.connectionTestResult.hidden = true;
  openModal(dom.settingsModal);
  dom.ghOwner.focus();
}

function showConnectionTestFeedback(message, statusClass) {
  dom.connectionTestResult.textContent = message;
  dom.connectionTestResult.className = `connection-result ${statusClass}`;
  dom.connectionTestResult.hidden = false;
}

async function handleTestConnection() {
  const candidate = sanitizeRepoConfig({
    owner: dom.ghOwner.value,
    repo: dom.ghRepo.value,
    branch: dom.ghBranch.value,
    token: dom.ghToken.value,
  });

  dom.ghOwner.value = candidate.owner;
  dom.ghRepo.value = candidate.repo;
  dom.ghBranch.value = candidate.branch;

  if (!candidate.owner || !candidate.repo) {
    showConnectionTestFeedback('Enter both GitHub username and repository name first.', 'is-error');
    return;
  }

  dom.testConnectionBtn.disabled = true;
  dom.testConnectionBtn.textContent = 'Testing...';

  try {
    const info = await testGitHubConnection(candidate);
    if (candidate.token && !info.canPush) {
      showConnectionTestFeedback(
        `Connected to ${info.fullName}, but this token does not appear to have push access. Check "Contents: Read and write" permissions.`,
        'is-warning'
      );
    } else if (!candidate.token) {
      showConnectionTestFeedback(
        `Connected to public repo ${info.fullName} (branch "${candidate.branch}") in read-only mode. Add a PAT to save changes.`,
        'is-warning'
      );
    } else if (info.isEmptyRepo) {
      showConnectionTestFeedback(
        `Connected to empty repo ${info.fullName}. Branch "${candidate.branch}" and data.json will be created automatically when you add your first item.`,
        'is-success'
      );
    } else {
      showConnectionTestFeedback(
        `Connected to ${info.fullName} (branch "${candidate.branch}") with read & write access.`,
        'is-success'
      );
    }
  } catch (err) {
    showConnectionTestFeedback(err.message, 'is-error');
  } finally {
    dom.testConnectionBtn.disabled = false;
    dom.testConnectionBtn.textContent = 'Test Connection';
  }
}

async function handleSaveSettings(event) {
  event.preventDefault();

  const candidate = sanitizeRepoConfig({
    owner: dom.ghOwner.value,
    repo: dom.ghRepo.value,
    branch: dom.ghBranch.value,
    token: dom.ghToken.value,
  });

  if (!candidate.owner || !candidate.repo) {
    showConnectionTestFeedback('GitHub Username and Repository Name are required.', 'is-error');
    return;
  }

  const saved = saveConfigToStorage(candidate);
  resetInMemoryLibraryState();
  closeModal(dom.settingsModal);
  showToast('Settings saved', `Connected to ${saved.owner}/${saved.repo} (${saved.branch}).`, 'success');
  await loadLibrary({ force: false, silent: false });
}

function handleClearSettings() {
  clearConfigStorage();
  dom.ghOwner.value = '';
  dom.ghRepo.value = '';
  dom.ghBranch.value = 'main';
  dom.ghToken.value = '';
  dom.connectionTestResult.hidden = true;
  closeModal(dom.settingsModal);
  showToast('Credentials cleared', 'GitHub settings and local repo cache were removed.', 'info');
  renderAll();
}

/* ============================================================================
   Add / Edit Item Modal (Type Toggle, Categories, Tag Sanitization)
   ============================================================================ */

function updateAllCodeCounters() {
  [dom.sectionHtml, dom.sectionCss, dom.sectionJs, dom.sectionOther].forEach((textarea) => {
    const counter = document.querySelector(`[data-counter-for="${textarea.id}"]`);
    if (counter) {
      const lines = countLines(textarea.value);
      counter.textContent = `${lines} ${lines === 1 ? 'line' : 'lines'}`;
    }
  });
}

function setFormEditorsDisabled(disabled) {
  [dom.sectionHtml, dom.sectionCss, dom.sectionJs, dom.sectionOther].forEach((el) => {
    el.disabled = disabled;
  });
}

function populateCategoryDropdown(type, selectedCategory = DEFAULT_CATEGORY) {
  const categories = getCategoriesForType(type, selectedCategory);
  dom.sectionCategory.textContent = '';

  const defaultOpt = document.createElement('option');
  defaultOpt.value = DEFAULT_CATEGORY;
  defaultOpt.textContent = 'Uncategorized (Default)';
  dom.sectionCategory.appendChild(defaultOpt);

  categories.forEach((cat) => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    dom.sectionCategory.appendChild(opt);
  });

  const addNewOpt = document.createElement('option');
  addNewOpt.value = ADD_NEW_CATEGORY_VALUE;
  addNewOpt.textContent = '+ Add New Category';
  dom.sectionCategory.appendChild(addNewOpt);

  const normalized = normalizeCategoryName(selectedCategory);
  const exists = Array.from(dom.sectionCategory.options).some((opt) => opt.value === normalized);
  dom.sectionCategory.value = exists ? normalized : DEFAULT_CATEGORY;
  state.lastValidCategory = dom.sectionCategory.value;
  dom.customCategoryBox.hidden = true;
}

function setFormItemType(type, preserveCategory = false) {
  const nextType = normalizeTypeKey(type);
  state.formType = nextType;

  const isPage = nextType === 'page';
  dom.typeToggleSection.classList.toggle('is-active', !isPage);
  dom.typeToggleSection.setAttribute('aria-pressed', String(!isPage));
  dom.typeTogglePage.classList.toggle('is-active', isPage);
  dom.typeTogglePage.setAttribute('aria-pressed', String(isPage));

  const targetCat = preserveCategory ? dom.sectionCategory.value : DEFAULT_CATEGORY;
  populateCategoryDropdown(
    nextType,
    targetCat === ADD_NEW_CATEGORY_VALUE ? DEFAULT_CATEGORY : targetCat
  );
  updateTargetFolderPreview();
}

function updateTargetFolderPreview() {
  const editingId = dom.editingSectionId.value.trim() || null;
  const rawCat =
    dom.sectionCategory.value === ADD_NEW_CATEGORY_VALUE
      ? state.lastValidCategory
      : dom.sectionCategory.value;
  const titleVal = dom.sectionTitle.value.trim() || 'your-item';
  const peerItems = state.itemsByType[state.formType] || [];
  const folderPath = buildUniqueFolderPath(state.formType, rawCat, titleVal, peerItems, editingId);
  dom.targetFolderPreview.textContent = `${folderPath}/`;
}

function handleCategoryDropdownChange() {
  if (dom.sectionCategory.value === ADD_NEW_CATEGORY_VALUE) {
    dom.customCategoryBox.hidden = false;
    dom.customCategoryInput.value = '';
    dom.customCategoryInput.focus();
    return;
  }
  state.lastValidCategory = dom.sectionCategory.value;
  dom.customCategoryBox.hidden = true;
  updateTargetFolderPreview();
}

function handleAddCustomCategory() {
  const name = dom.customCategoryInput.value.trim();
  if (!name) {
    showToast('Category name required', 'Enter a name for the new category.', 'warning');
    dom.customCategoryInput.focus();
    return;
  }

  const key = normalizeTypeKey(state.formType);
  const existingAll = [DEFAULT_CATEGORY, ...getCategoriesForType(key)].map((c) => c.toLowerCase());

  if (!existingAll.includes(name.toLowerCase())) {
    state.manifest.customCategories[key] = [...(state.manifest.customCategories[key] || []), name];
    showToast('Category added', `"${name}" will be saved in data.json when you push.`, 'success', 3000);
  }

  populateCategoryDropdown(key, name);
  dom.customCategoryInput.value = '';
  dom.customCategoryBox.hidden = true;
  updateTargetFolderPreview();
}

function handleCancelCustomCategory() {
  dom.customCategoryBox.hidden = true;
  dom.sectionCategory.value = state.lastValidCategory || DEFAULT_CATEGORY;
  updateTargetFolderPreview();
}

function clearSelectedImageAsset() {
  if (state.selectedImageAsset?.objectUrl) {
    URL.revokeObjectURL(state.selectedImageAsset.objectUrl);
  }
  state.selectedImageAsset = null;
  state.selectedImageFile = null;
}

function resetImagePickerState() {
  clearSelectedImageAsset();
  state.isCompressingImage = false;
  state.existingImagePath = '';
  state.existingImageUrl = '';
  state.existingImageFilename = '';
  state.removeExistingImage = false;
  dom.sectionImageInput.value = '';
  dom.imagePreviewBox.hidden = true;
  dom.imagePreviewImg.src = '';
  dom.imagePreviewName.textContent = '';
  if (dom.imagePreviewSub) {
    dom.imagePreviewSub.textContent = '';
    dom.imagePreviewSub.hidden = true;
  }
  dom.imageDropzone.classList.remove('is-pasted');
  dom.uploadDropzoneLabel.textContent = DEFAULT_UPLOAD_DROPZONE_TEXT;
}

function showImagePreview(src, label, subtitle = '') {
  dom.imagePreviewImg.src = src;
  dom.imagePreviewName.textContent = label;
  if (dom.imagePreviewSub) {
    if (subtitle) {
      dom.imagePreviewSub.textContent = subtitle;
      dom.imagePreviewSub.hidden = false;
    } else {
      dom.imagePreviewSub.textContent = '';
      dom.imagePreviewSub.hidden = true;
    }
  }
  dom.imagePreviewBox.hidden = false;
}

async function handleSelectedImageFile(file, { source = 'picker' } = {}) {
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast('Invalid file', 'Please select a PNG, JPEG, WebP, GIF, or SVG image.', 'error');
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    showToast('Image too large', 'Please select an image smaller than 10 MB.', 'error');
    return;
  }

  state.isCompressingImage = true;
  dom.uploadDropzoneLabel.textContent = 'Compressing preview image to WebP...';

  try {
    const compressed = await compressImageToWebP(file);
    clearSelectedImageAsset();

    const objectUrl = URL.createObjectURL(compressed.blob);
    state.selectedImageAsset = {
      ...compressed,
      objectUrl,
    };
    state.selectedImageFile = compressed.blob;
    state.removeExistingImage = false;

    const primaryLabel = `${compressed.filename} • ${formatFileSize(compressed.compressedSize)}`;
    const dimPart =
      compressed.width && compressed.height
        ? `${compressed.width}×${compressed.height} px`
        : '';

    let savingsPart = '';
    if (compressed.wasCompressed && compressed.originalSize > 0) {
      const pct = Math.round(
        ((compressed.originalSize - compressed.compressedSize) / compressed.originalSize) * 100
      );
      if (pct > 0) {
        savingsPart = `Saved ${pct}% (was ${formatFileSize(compressed.originalSize)})`;
      } else {
        savingsPart = 'Converted to WebP';
      }
    }

    const subtitle = [dimPart, savingsPart].filter(Boolean).join(' · ');
    showImagePreview(objectUrl, primaryLabel, subtitle);
    dom.uploadDropzoneLabel.textContent =
      source === 'paste'
        ? `Pasted & compressed: ${primaryLabel}`
        : `Ready to upload: ${primaryLabel}`;

    if (source === 'paste') {
      dom.imageDropzone.classList.add('is-pasted');
      window.setTimeout(() => {
        dom.imageDropzone.classList.remove('is-pasted');
      }, 1200);
      showToast(
        'Screenshot pasted',
        `Attached as ${primaryLabel}.`,
        'success',
        2600
      );
    }
  } catch (err) {
    showToast('Image processing failed', err.message || 'Could not process image.', 'error');
    dom.uploadDropzoneLabel.textContent = DEFAULT_UPLOAD_DROPZONE_TEXT;
  } finally {
    state.isCompressingImage = false;
  }
}

function handleFormModalPaste(event) {
  if (dom.sectionFormModal.hidden || state.isSaving) return;

  const items = event.clipboardData?.items;
  if (!items || items.length === 0) return;

  let imageFile = null;
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
      imageFile = item.getAsFile();
      if (imageFile) break;
    }
  }

  // Only intercept when clipboard carries an image; never interfere with normal code/text paste
  if (!imageFile) return;

  event.preventDefault();
  handleSelectedImageFile(imageFile, { source: 'paste' });
}

function ensureWriteAccessOrPrompt() {
  if (!hasWriteConfig()) {
    showToast(
      'GitHub PAT required',
      'Configure your GitHub username, repository, and Fine-Grained PAT before pushing changes.',
      'warning',
      5000
    );
    openSettingsModal();
    return false;
  }
  return true;
}

function openAddItemModal() {
  closeMobileSidebar();
  if (!ensureWriteAccessOrPrompt()) return;

  dom.sectionForm.reset();
  dom.editingSectionId.value = '';
  dom.editCodeLoadingNotice.hidden = true;
  setFormEditorsDisabled(false);

  const initialType = state.activeView === 'page' ? 'page' : 'section';
  setFormItemType(initialType, false);

  dom.sectionFormModalTitle.textContent = 'Add Code Item';
  dom.sectionFormModalSubtitle.textContent = `Commits files to your folder and updates its type index & data.json in ${state.config.owner}/${state.config.repo}.`;
  dom.submitSectionBtnLabel.textContent = 'Save & Push to GitHub';
  dom.submitSectionBtn.disabled = false;

  resetImagePickerState();
  updateAllCodeCounters();
  updateTargetFolderPreview();
  openModal(dom.sectionFormModal);
  dom.sectionTitle.focus();
}

async function openEditItemModal(itemId) {
  if (!ensureWriteAccessOrPrompt()) return;

  const item = findLoadedItemById(itemId);
  if (!item) return;

  dom.sectionForm.reset();
  dom.editingSectionId.value = item.id;
  dom.sectionTitle.value = item.title;
  dom.sectionTags.value = item.tags.join(', ');

  setFormItemType(item.type, false);
  populateCategoryDropdown(item.type, item.category);
  updateTargetFolderPreview();

  dom.sectionFormModalTitle.textContent = item.isLegacy
    ? 'Edit & Migrate Legacy Item'
    : 'Edit Code Item';
  dom.sectionFormModalSubtitle.textContent = item.isLegacy
    ? 'Saving will move this legacy entry into its own GitHub folder.'
    : `Editing "${item.folderPath}/" on branch "${state.config.branch}".`;
  dom.submitSectionBtnLabel.textContent = 'Update & Push to GitHub';

  resetImagePickerState();
  state.existingImagePath = getItemImageRepoPath(item);
  state.existingImageUrl = item.legacyImageUrl || '';
  state.existingImageFilename =
    item.files?.image || (state.existingImagePath ? state.existingImagePath.split('/').pop() : '');

  if (state.existingImagePath || state.existingImageUrl) {
    const label = state.existingImageFilename || 'Current preview image';
    resolveItemImageObjectUrl(item).then((resolvedUrl) => {
      if (
        resolvedUrl &&
        dom.editingSectionId.value === item.id &&
        !state.removeExistingImage &&
        !state.selectedImageFile
      ) {
        showImagePreview(resolvedUrl, label);
      }
    });
  }

  openModal(dom.sectionFormModal);

  if (item.isLegacy) {
    dom.editCodeLoadingNotice.hidden = true;
    setFormEditorsDisabled(false);
    dom.sectionHtml.value = item.legacyCode?.html || '';
    dom.sectionCss.value = item.legacyCode?.css || '';
    dom.sectionJs.value = item.legacyCode?.js || '';
    dom.sectionOther.value = item.legacyCode?.other || '';
    dom.submitSectionBtn.disabled = false;
    updateAllCodeCounters();
    dom.sectionTitle.focus();
    return;
  }

  state.isLoadingEditCode = true;
  dom.editCodeLoadingNotice.hidden = false;
  setFormEditorsDisabled(true);
  dom.submitSectionBtn.disabled = true;
  updateAllCodeCounters();

  try {
    const loaded = await loadItemCodeOnDemand(item);
    if (dom.editingSectionId.value !== item.id) return;
    dom.sectionHtml.value = loaded.html;
    dom.sectionCss.value = loaded.css;
    dom.sectionJs.value = loaded.js;
    dom.sectionOther.value = loaded.other;
    updateAllCodeCounters();
  } catch (err) {
    showToast('Failed to load code files', err.message, 'error', 6000);
    closeModal(dom.sectionFormModal);
  } finally {
    state.isLoadingEditCode = false;
    dom.editCodeLoadingNotice.hidden = true;
    setFormEditorsDisabled(false);
    dom.submitSectionBtn.disabled = false;
  }
}

function setFormSubmitting(isSubmitting, statusText) {
  state.isSaving = isSubmitting;
  const spinner = dom.submitSectionBtn.querySelector('.btn-spinner');
  dom.submitSectionBtn.disabled = isSubmitting;
  if (spinner) {
    spinner.hidden = !isSubmitting;
  }
  if (statusText) {
    dom.submitSectionBtnLabel.textContent = statusText;
  }
  setSyncIndicator(isSubmitting);
}

/* ============================================================================
   CRUD Across Split Indexes (Create, Same-Type Edit, Cross-Type Move, Delete)
   ============================================================================ */

async function syncFolderFilesOnGitHub({
  isEditing,
  oldItem,
  oldFolderPath,
  newFolderPath,
  title,
  codeValues,
  uploadedNewImageBase64,
  uploadedNewImageMime,
  uploadedNewImageBlob,
  newImageFilename,
  versionStamp,
}) {
  const isMovingOrMigrating = !isEditing || !oldFolderPath || oldFolderPath !== newFolderPath;
  const savedFiles = {
    html: null,
    css: null,
    js: null,
    other: null,
    image: null,
  };

  if (isMovingOrMigrating) {
    let copiedImageBase64 = null;
    let copiedImageBlob = null;
    let copiedImageFilename = null;
    let copiedImageMime = '';

    if (!state.selectedImageFile && !state.removeExistingImage && oldItem) {
      const oldImgRepoPath = getItemImageRepoPath(oldItem);
      if (oldImgRepoPath) {
        setFormSubmitting(true, 'Copying Preview...');
        const oldCacheKey = buildImageCacheKey(
          oldImgRepoPath,
          getItemImageVersionStamp(oldItem),
          state.config
        );
        const memCached = state.imageCache.get(oldCacheKey);
        const idbCached = !memCached ? await idbGetImage(oldCacheKey) : null;
        const cachedBlob = memCached?.blob || idbCached?.blob || null;

        if (cachedBlob) {
          copiedImageBlob = cachedBlob;
          copiedImageMime =
            memCached?.mime || idbCached?.mime || cachedBlob.type || getMimeFromPath(oldImgRepoPath);
          copiedImageBase64 = await blobToBase64(cachedBlob);
        } else {
          const rawImg = await fetchGitHubFileRaw(oldImgRepoPath, state.config);
          if (rawImg?.base64) {
            copiedImageBase64 = rawImg.base64;
            copiedImageMime = getMimeFromPath(oldImgRepoPath);
            copiedImageBlob = base64ToBlob(rawImg.base64, copiedImageMime);
          }
        }
        if (copiedImageBase64) {
          const ext = getFileExtensionFromPath(oldImgRepoPath);
          copiedImageFilename = `preview.${ext}`;
        }
      }
    }

    const destExistingFiles = await listGitHubFolderFiles(newFolderPath, state.config);
    const destShaByName = new Map(destExistingFiles.map((f) => [f.name, f.sha]));

    for (const slot of CODE_FILE_SLOTS) {
      const content = codeValues[slot.key];
      if (content.trim()) {
        setFormSubmitting(true, `Uploading ${slot.label}...`);
        const targetPath = `${newFolderPath}/${slot.filename}`;
        const sha = destShaByName.get(slot.filename) || null;
        await putGitHubBase64File(
          targetPath,
          encodeBase64UTF8(content),
          `${isEditing ? 'Update' : 'Add'} ${title}: ${slot.filename}`,
          sha,
          state.config
        );
        savedFiles[slot.key] = slot.filename;
      }
    }

    if (uploadedNewImageBase64 && newImageFilename) {
      setFormSubmitting(true, 'Uploading Preview...');
      const imgTargetPath = `${newFolderPath}/${newImageFilename}`;
      const sha = destShaByName.get(newImageFilename) || null;
      await putGitHubBase64File(
        imgTargetPath,
        uploadedNewImageBase64,
        `${isEditing ? 'Update' : 'Add'} ${title}: ${newImageFilename}`,
        sha,
        state.config
      );
      savedFiles.image = newImageFilename;

      invalidateImageCachePath(imgTargetPath, state.config);
      const blob =
        uploadedNewImageBlob || base64ToBlob(uploadedNewImageBase64, uploadedNewImageMime);
      storeImageInCaches(imgTargetPath, versionStamp, blob, uploadedNewImageMime, state.config);
    } else if (copiedImageBase64 && copiedImageFilename) {
      setFormSubmitting(true, 'Uploading Preview...');
      const imgTargetPath = `${newFolderPath}/${copiedImageFilename}`;
      const sha = destShaByName.get(copiedImageFilename) || null;
      await putGitHubBase64File(
        imgTargetPath,
        copiedImageBase64,
        `Move ${title}: ${copiedImageFilename}`,
        sha,
        state.config
      );
      savedFiles.image = copiedImageFilename;

      invalidateImageCachePath(imgTargetPath, state.config);
      const blob = copiedImageBlob || base64ToBlob(copiedImageBase64, copiedImageMime);
      storeImageInCaches(imgTargetPath, versionStamp, blob, copiedImageMime, state.config);
    }

    if (isEditing && oldFolderPath && oldFolderPath !== newFolderPath) {
      setFormSubmitting(true, 'Cleaning Old Folder...');
      await deleteGitHubFolderContents(oldFolderPath, `Move ${title}`, state.config);
      if (oldItem?.files?.image) {
        invalidateImageCachePath(`${oldFolderPath}/${oldItem.files.image}`, state.config);
      }
    } else if (isEditing && !oldFolderPath && oldItem?.legacyImagePath) {
      if (savedFiles.image || state.removeExistingImage) {
        setFormSubmitting(true, 'Cleaning Legacy Image...');
        await deleteGitHubFile(
          oldItem.legacyImagePath,
          `Migrate ${title}: remove legacy image`,
          null,
          state.config
        );
        invalidateImageCachePath(oldItem.legacyImagePath, state.config);
      }
    }
  } else {
    // In-place edit (same folderPath)
    const existingFolderFiles = await listGitHubFolderFiles(newFolderPath, state.config);
    const shaByName = new Map(existingFolderFiles.map((f) => [f.name, f.sha]));

    for (const slot of CODE_FILE_SLOTS) {
      const content = codeValues[slot.key];
      const targetPath = `${newFolderPath}/${slot.filename}`;
      const existingSha = shaByName.get(slot.filename) || null;

      if (content.trim()) {
        setFormSubmitting(true, `Uploading ${slot.label}...`);
        await putGitHubBase64File(
          targetPath,
          encodeBase64UTF8(content),
          `Update ${title}: ${slot.filename}`,
          existingSha,
          state.config
        );
        savedFiles[slot.key] = slot.filename;
      } else if (existingSha) {
        setFormSubmitting(true, `Removing ${slot.filename}...`);
        await deleteGitHubFile(
          targetPath,
          `Update ${title}: remove cleared ${slot.filename}`,
          existingSha,
          state.config
        );
        savedFiles[slot.key] = null;
      }
    }

    const oldImgName = oldItem?.files?.image || null;
    if (uploadedNewImageBase64 && newImageFilename) {
      setFormSubmitting(true, 'Uploading Preview...');
      const imgTargetPath = `${newFolderPath}/${newImageFilename}`;
      const existingSha = shaByName.get(newImageFilename) || null;
      await putGitHubBase64File(
        imgTargetPath,
        uploadedNewImageBase64,
        `Update ${title}: ${newImageFilename}`,
        existingSha,
        state.config
      );
      savedFiles.image = newImageFilename;

      if (oldImgName && oldImgName !== newImageFilename && shaByName.has(oldImgName)) {
        setFormSubmitting(true, 'Removing Old Preview...');
        await deleteGitHubFile(
          `${newFolderPath}/${oldImgName}`,
          `Update ${title}: remove old ${oldImgName}`,
          shaByName.get(oldImgName),
          state.config
        );
        invalidateImageCachePath(`${newFolderPath}/${oldImgName}`, state.config);
      }

      invalidateImageCachePath(imgTargetPath, state.config);
      const blob =
        uploadedNewImageBlob || base64ToBlob(uploadedNewImageBase64, uploadedNewImageMime);
      storeImageInCaches(imgTargetPath, versionStamp, blob, uploadedNewImageMime, state.config);
    } else if (state.removeExistingImage) {
      if (oldImgName && shaByName.has(oldImgName)) {
        setFormSubmitting(true, 'Removing Preview...');
        await deleteGitHubFile(
          `${newFolderPath}/${oldImgName}`,
          `Update ${title}: remove preview image`,
          shaByName.get(oldImgName),
          state.config
        );
        invalidateImageCachePath(`${newFolderPath}/${oldImgName}`, state.config);
      }
      savedFiles.image = null;
    } else {
      savedFiles.image = oldImgName;
      // Carry forward the unchanged image Blob to the new updatedAt cache key so re-render is instant
      if (oldImgName && oldItem) {
        const unchangedPath = `${newFolderPath}/${oldImgName}`;
        const prevKey = buildImageCacheKey(
          unchangedPath,
          getItemImageVersionStamp(oldItem),
          state.config
        );
        const prevMem = state.imageCache.get(prevKey);
        const prevIdb = !prevMem ? await idbGetImage(prevKey) : null;
        const existingBlob = prevMem?.blob || prevIdb?.blob || null;
        if (existingBlob) {
          const mime =
            prevMem?.mime || prevIdb?.mime || existingBlob.type || getMimeFromPath(unchangedPath);
          storeImageInCaches(unchangedPath, versionStamp, existingBlob, mime, state.config);
        }
      }
    }
  }

  return savedFiles;
}

async function handleSectionFormSubmit(event) {
  event.preventDefault();
  if (state.isSaving || state.isLoadingEditCode) return;
  if (state.isCompressingImage) {
    showToast('Compressing image', 'Please wait a moment while WebP compression finishes.', 'info');
    return;
  }
  if (!ensureWriteAccessOrPrompt()) return;

  const title = dom.sectionTitle.value.trim();
  const newType = normalizeTypeKey(state.formType);
  const rawCategory =
    dom.sectionCategory.value === ADD_NEW_CATEGORY_VALUE
      ? state.lastValidCategory
      : dom.sectionCategory.value;
  const category = normalizeCategoryName(rawCategory);
  // Automatically clean, normalize, and deduplicate tags
  const tags = parseTagsInput(dom.sectionTags.value);
  dom.sectionTags.value = tags.join(', ');

  const codeValues = {
    html: dom.sectionHtml.value,
    css: dom.sectionCss.value,
    js: dom.sectionJs.value,
    other: dom.sectionOther.value,
  };

  const editingId = dom.editingSectionId.value.trim();
  const isEditing = Boolean(editingId);

  if (!title) {
    showToast('Title required', 'Please enter a title for this item.', 'error');
    dom.sectionTitle.focus();
    return;
  }

  const hasAnyCode = CODE_FILE_SLOTS.some((slot) => codeValues[slot.key].trim().length > 0);
  const willKeepExistingImage = Boolean(
    !state.removeExistingImage && (state.existingImagePath || state.existingImageUrl)
  );
  if (!hasAnyCode && !state.selectedImageFile && !willKeepExistingImage) {
    showToast(
      'No content provided',
      'Add code in at least one editor field (HTML, CSS, JS, or Notes) before saving.',
      'warning'
    );
    return;
  }

  try {
    setFormSubmitting(true, 'Syncing manifest...');
    const latestManifestRes = await fetchManifestFromGitHub(state.config);
    const mergedCustomCategories = normalizeCustomCategories({
      section: [
        ...(latestManifestRes.manifest.customCategories?.section || []),
        ...(state.manifest.customCategories?.section || []),
      ],
      page: [
        ...(latestManifestRes.manifest.customCategories?.page || []),
        ...(state.manifest.customCategories?.page || []),
      ],
    });

    // Prepare compressed WebP (or fallback) preview image binary if selected
    let uploadedNewImageBase64 = null;
    let uploadedNewImageMime = '';
    let uploadedNewImageBlob = null;
    let newImageFilename = null;

    if (state.selectedImageAsset?.blob) {
      if (state.selectedImageAsset.blob.size > MAX_IMAGE_BYTES) {
        throw new Error('Preview image exceeds the 10 MB limit.');
      }
      uploadedNewImageBlob = state.selectedImageAsset.blob;
      uploadedNewImageBase64 = await blobToBase64(state.selectedImageAsset.blob);
      uploadedNewImageMime = state.selectedImageAsset.mime || 'image/webp';
      newImageFilename = state.selectedImageAsset.filename || 'preview.webp';
    } else if (state.selectedImageFile) {
      if (state.selectedImageFile.size > MAX_IMAGE_BYTES) {
        throw new Error('Preview image exceeds the 10 MB limit.');
      }
      const readImg = await readFileAsBase64(state.selectedImageFile);
      uploadedNewImageBlob = state.selectedImageFile;
      uploadedNewImageBase64 = readImg.base64;
      uploadedNewImageMime =
        state.selectedImageFile.type || getMimeFromPath(state.selectedImageFile.name);
      const ext = getFileExtensionFromFile(state.selectedImageFile);
      newImageFilename = `preview.${ext}`;
    }

    const nowIso = new Date().toISOString();

    // =========================================================================
    // PATH A: Legacy single-file data.json (if user hasn't clicked Migrate Now)
    // =========================================================================
    if (latestManifestRes.isLegacy && latestManifestRes.legacyItemsByType) {
      const legacyItems = [
        ...(latestManifestRes.legacyItemsByType.section || []),
        ...(latestManifestRes.legacyItemsByType.page || []),
      ];
      const oldIdx = isEditing ? legacyItems.findIndex((it) => it.id === editingId) : -1;
      if (isEditing && oldIdx === -1) {
        throw new Error('This item no longer exists in data.json on GitHub.');
      }
      const oldItem = isEditing ? legacyItems[oldIdx] : null;
      const oldFolderPath = oldItem?.folderPath || '';
      const newFolderPath = buildUniqueFolderPath(
        newType,
        category,
        title,
        legacyItems,
        editingId || null
      );

      const savedFiles = await syncFolderFilesOnGitHub({
        isEditing,
        oldItem,
        oldFolderPath,
        newFolderPath,
        title,
        codeValues,
        uploadedNewImageBase64,
        uploadedNewImageMime,
        uploadedNewImageBlob,
        newImageFilename,
        versionStamp: nowIso,
      });

      const savedItem = normalizeItem({
        id: isEditing ? oldItem.id : generateId(),
        type: newType,
        title,
        category,
        tags,
        folderPath: newFolderPath,
        files: savedFiles,
        createdAt: isEditing ? oldItem.createdAt : nowIso,
        updatedAt: nowIso,
      });

      if (isEditing) {
        legacyItems[oldIdx] = savedItem;
      } else {
        legacyItems.unshift(savedItem);
      }

      setFormSubmitting(true, 'Updating data.json...');
      const freshMeta = await fetchGitHubFileRaw(MANIFEST_FILE_PATH, state.config);
      const legacyPayload = {
        version: 2,
        customCategories: mergedCustomCategories,
        items: legacyItems.map(serializeItemForIndex),
      };
      const newSha = await putGitHubBase64File(
        MANIFEST_FILE_PATH,
        encodeBase64UTF8(`${JSON.stringify(legacyPayload, null, 2)}\n`),
        `${isEditing ? 'Update' : 'Add'} ${newType}: ${title}`,
        freshMeta?.sha || latestManifestRes.sha,
        state.config
      );

      // Update local state
      const byType = createEmptyTypeMap(() => []);
      legacyItems.forEach((it) => byType[it.type].push(it));
      state.itemsByType = byType;
      state.manifestSha = newSha;
      state.isLegacyManifest = true;
      state.manifest.customCategories = mergedCustomCategories;
      state.manifest.updatedAt = nowIso;
      INDEX_TYPE_KEYS.forEach((k) => {
        state.manifest.indexes[k].count = byType[k].length;
        state.manifest.indexes[k].updatedAt = nowIso;
        state.loadedTypes.add(k);
        state.indexSyncedTimestamps[k] = nowIso;
        writeCachedTypeIndex(k, byType[k], nowIso, state.config);
      });
      writeCachedManifest(state.manifest, true, state.config);
      state.codeCache.set(getItemCacheKey(savedItem), { ...codeValues });
      state.syncStatus = 'synced';

      closeModal(dom.sectionFormModal);
      renderAll();
      if (isEditing && state.viewingItemId === savedItem.id && !dom.viewerModal.hidden) {
        state.viewerLoadedCode = { ...codeValues };
        renderViewerContent(savedItem);
      }
      showToast(
        isEditing ? 'Item updated on GitHub' : 'Item pushed to GitHub',
        `Saved to ${newFolderPath}/ and updated data.json.`,
        'success'
      );
      return;
    }

    // =========================================================================
    // PATH B: Modern v2 Manifest + Type-Wise Split JSON Indexes
    // =========================================================================
    const oldItemInMemory = isEditing ? findLoadedItemById(editingId) : null;
    const oldType = oldItemInMemory ? oldItemInMemory.type : newType;
    const isCrossTypeMove = isEditing && oldType !== newType;

    // Fetch ONLY the affected type index(es) from GitHub
    const targetIndexRes = await fetchTypeIndexFromGitHub(newType, state.config);
    let sourceIndexRes = targetIndexRes;
    if (isCrossTypeMove) {
      sourceIndexRes = await fetchTypeIndexFromGitHub(oldType, state.config);
    }

    const oldIndexInSource = isEditing
      ? sourceIndexRes.items.findIndex((it) => it.id === editingId)
      : -1;
    if (isEditing && oldIndexInSource === -1) {
      throw new Error(`This item no longer exists in ${INDEX_TYPES[oldType].indexPath}.`);
    }

    const oldItem = isEditing ? sourceIndexRes.items[oldIndexInSource] : null;
    const oldFolderPath = oldItem?.folderPath || '';
    const newFolderPath = buildUniqueFolderPath(
      newType,
      category,
      title,
      targetIndexRes.items,
      editingId || null
    );

    const savedFiles = await syncFolderFilesOnGitHub({
      isEditing,
      oldItem,
      oldFolderPath,
      newFolderPath,
      title,
      codeValues,
      uploadedNewImageBase64,
      uploadedNewImageMime,
      uploadedNewImageBlob,
      newImageFilename,
      versionStamp: nowIso,
    });

    const savedItem = normalizeItem({
      id: isEditing ? oldItem.id : generateId(),
      type: newType,
      title,
      category,
      tags,
      folderPath: newFolderPath,
      files: savedFiles,
      createdAt: isEditing ? oldItem.createdAt : nowIso,
      updatedAt: nowIso,
    });

    const nextManifest = normalizeManifestObject(latestManifestRes.manifest);
    nextManifest.updatedAt = nowIso;
    nextManifest.customCategories = mergedCustomCategories;

    if (isCrossTypeMove) {
      // Remove from old type index, add to new type index
      const nextOldItems = sourceIndexRes.items.filter((it) => it.id !== editingId);
      const nextNewItems = [savedItem, ...targetIndexRes.items.filter((it) => it.id !== editingId)];

      setFormSubmitting(true, `Updating ${INDEX_TYPES[oldType].indexPath}...`);
      const oldIdxSha = await commitTypeIndexToGitHub(
        oldType,
        nextOldItems,
        sourceIndexRes.sha,
        `Move ${title}: remove from ${INDEX_TYPES[oldType].indexPath}`,
        state.config
      );

      setFormSubmitting(true, `Updating ${INDEX_TYPES[newType].indexPath}...`);
      const newIdxSha = await commitTypeIndexToGitHub(
        newType,
        nextNewItems,
        targetIndexRes.sha,
        `Move ${title}: add to ${INDEX_TYPES[newType].indexPath}`,
        state.config
      );

      nextManifest.indexes[oldType] = {
        path: INDEX_TYPES[oldType].indexPath,
        count: nextOldItems.length,
        updatedAt: nowIso,
      };
      nextManifest.indexes[newType] = {
        path: INDEX_TYPES[newType].indexPath,
        count: nextNewItems.length,
        updatedAt: nowIso,
      };

      state.itemsByType[oldType] = nextOldItems;
      state.indexShas[oldType] = oldIdxSha;
      state.loadedTypes.add(oldType);
      state.indexSyncedTimestamps[oldType] = nowIso;
      writeCachedTypeIndex(oldType, nextOldItems, nowIso, state.config);

      state.itemsByType[newType] = nextNewItems;
      state.indexShas[newType] = newIdxSha;
      state.loadedTypes.add(newType);
      state.indexSyncedTimestamps[newType] = nowIso;
      writeCachedTypeIndex(newType, nextNewItems, nowIso, state.config);
    } else {
      // Same-type Create or Edit -> touch ONLY that type's index.json
      const nextTargetItems = [...targetIndexRes.items];
      if (isEditing) {
        nextTargetItems[oldIndexInSource] = savedItem;
      } else {
        nextTargetItems.unshift(savedItem);
      }

      setFormSubmitting(true, `Updating ${INDEX_TYPES[newType].indexPath}...`);
      const targetIdxSha = await commitTypeIndexToGitHub(
        newType,
        nextTargetItems,
        targetIndexRes.sha,
        `${isEditing ? 'Update' : 'Add'} ${newType}: ${title}`,
        state.config
      );

      nextManifest.indexes[newType] = {
        path: INDEX_TYPES[newType].indexPath,
        count: nextTargetItems.length,
        updatedAt: nowIso,
      };

      state.itemsByType[newType] = nextTargetItems;
      state.indexShas[newType] = targetIdxSha;
      state.loadedTypes.add(newType);
      state.indexSyncedTimestamps[newType] = nowIso;
      writeCachedTypeIndex(newType, nextTargetItems, nowIso, state.config);
    }

    // Update root manifest data.json
    setFormSubmitting(true, 'Updating data.json...');
    const freshManifestMeta = await fetchGitHubFileRaw(MANIFEST_FILE_PATH, state.config);
    const newManifestSha = await commitManifestToGitHub(
      nextManifest,
      freshManifestMeta?.sha || latestManifestRes.sha,
      `${isEditing ? 'Update' : 'Add'} ${newType}: ${title} (${newFolderPath})`,
      state.config
    );

    state.manifest = nextManifest;
    state.manifestSha = newManifestSha;
    state.isLegacyManifest = false;
    state.syncStatus = 'synced';
    writeCachedManifest(nextManifest, false, state.config);
    state.codeCache.set(getItemCacheKey(savedItem), { ...codeValues });

    closeModal(dom.sectionFormModal);
    renderAll();

    if (isEditing && state.viewingItemId === savedItem.id && !dom.viewerModal.hidden) {
      state.viewerLoadedCode = { ...codeValues };
      renderViewerContent(savedItem);
    }

    showToast(
      isEditing ? 'Item updated on GitHub' : 'Item pushed to GitHub',
      `Saved to ${newFolderPath}/ and updated ${INDEX_TYPES[newType].indexPath}.`,
      'success'
    );
  } catch (err) {
    showToast('Push failed', err.message, 'error', 6500);
  } finally {
    setFormSubmitting(
      false,
      isEditing ? 'Update & Push to GitHub' : 'Save & Push to GitHub'
    );
  }
}

/* ============================================================================
   Smart Universal Preview Engine & Item Detail Code Viewer Modal
   ============================================================================ */

function escapeClosingScriptTags(code) {
  return String(code || '').replace(/<\/(script)/gi, '<\\/$1');
}

function escapeClosingStyleTags(code) {
  return String(code || '').replace(/<\/(style)/gi, '<\\/$1');
}

function buildPreviewErrorBridgeScript(previewId) {
  const safeId = JSON.stringify(String(previewId || ''));
  return [
    '<script data-shelfcode-error-bridge>',
    '(function(){',
    '  var pid = ' + safeId + ';',
    '  function report(msg, line, col) {',
    '    try {',
    '      if (window.parent && window.parent !== window) {',
    '        window.parent.postMessage({',
    '          type: "shelfcode:preview-error",',
    '          previewId: pid,',
    '          message: String(msg || "Unknown runtime error"),',
    '          line: Number(line) || 0,',
    '          column: Number(col) || 0',
    '        }, "*");',
    '      }',
    '    } catch (_) {}',
    '  }',
    '  var prevOnError = window.onerror;',
    '  window.onerror = function(message, source, lineno, colno, error) {',
    '    var text = (error && error.message) ? error.message : String(message || "Script error");',
    '    report(text, lineno, colno);',
    '    if (typeof prevOnError === "function") {',
    '      return prevOnError.apply(this, arguments);',
    '    }',
    '    return false;',
    '  };',
    '  window.addEventListener("unhandledrejection", function(event) {',
    '    var reason = event && event.reason;',
    '    var text = reason && reason.message ? reason.message : String(reason || "Unhandled promise rejection");',
    '    report(text, 0, 0);',
    '  });',
    '})();',
    '</' + 'script>',
  ].join('\n');
}

/**
 * Smart Universal HTML Combiner:
 * Supports BOTH full HTML documents (with inline CSS/JS) and separated HTML/CSS/JS files.
 * Never includes notes.txt (other).
 */
function buildPreviewDocument({ html = '', css = '', js = '' } = {}, previewId = '') {
  const rawHtml = typeof html === 'string' ? html : '';
  const rawCss = typeof css === 'string' ? css : '';
  const rawJs = typeof js === 'string' ? js : '';

  const hasCss = rawCss.trim().length > 0;
  const hasJs = rawJs.trim().length > 0;

  const errorBridgeScript = buildPreviewErrorBridgeScript(previewId);
  const styleBlock = hasCss
    ? ['<style data-shelfcode-css>', escapeClosingStyleTags(rawCss), '</style>'].join('\n')
    : '';
  const scriptBlock = hasJs
    ? ['<script data-shelfcode-js>', escapeClosingScriptTags(rawJs), '</' + 'script>'].join('\n')
    : '';

  const isFullHtmlDocument = /<!doctype\s+html/i.test(rawHtml) || /<html[\s>]/i.test(rawHtml);

  // Case A: Full HTML Document (do not wrap inside another <html><body> shell)
  if (isFullHtmlDocument) {
    let doc = rawHtml;

    // Strip broken relative local stylesheet links ONLY when separate style.css content is injected
    if (hasCss) {
      doc = doc.replace(
        /<link\b[^>]*\bhref\s*=\s*["'](?:\.?\/)?style\.css(?:[?#][^"']*)?["'][^>]*\/?>/gi,
        ''
      );
    }

    // Strip broken relative local script tags ONLY when separate script.js content is injected
    if (hasJs) {
      doc = doc.replace(
        /<script\b[^>]*\bsrc\s*=\s*["'](?:\.?\/)?script\.js(?:[?#][^"']*)?["'][^>]*>\s*<\/script>/gi,
        ''
      );
    }

    // Inject runtime error bridge early so inline & external script errors are captured
    if (/<head[\s>][^>]*>/i.test(doc)) {
      doc = doc.replace(/<head[\s>][^>]*>/i, (match) => `${match}\n${errorBridgeScript}`);
    } else if (/<html[\s>][^>]*>/i.test(doc)) {
      doc = doc.replace(/<html[\s>][^>]*>/i, (match) => `${match}\n${errorBridgeScript}`);
    } else {
      doc = `${errorBridgeScript}\n${doc}`;
    }

    // Inject separate CSS right before </head> (or prepend if no </head> exists)
    if (hasCss) {
      if (/<\/head>/i.test(doc)) {
        doc = doc.replace(/<\/head>/i, () => `${styleBlock}\n</head>`);
      } else if (/<body[\s>][^>]*>/i.test(doc)) {
        doc = doc.replace(/<body[\s>][^>]*>/i, (match) => `${styleBlock}\n${match}`);
      } else {
        doc = `${styleBlock}\n${doc}`;
      }
    }

    // Inject separate JS right before closing </body> (or append to end if no </body> exists)
    if (hasJs) {
      if (/<\/body>/i.test(doc)) {
        doc = doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${scriptBlock}\n</body>`);
      } else if (/<\/html>/i.test(doc)) {
        doc = doc.replace(/<\/html>(?![\s\S]*<\/html>)/i, () => `${scriptBlock}\n</html>`);
      } else {
        doc = `${doc}\n${scriptBlock}`;
      }
    }

    return doc;
  }

  // Case B: Separated HTML / CSS / JS Snippet
  const parts = [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="UTF-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    errorBridgeScript,
    '  <style data-shelfcode-base>',
    '    *, *::before, *::after { box-sizing: border-box; }',
    '    html, body { margin: 0; padding: 0; min-height: 100%; }',
    '  </style>',
  ];

  if (hasCss) {
    parts.push(styleBlock);
  }

  parts.push('</head>', '<body>', rawHtml);

  if (hasJs) {
    parts.push(scriptBlock);
  }

  parts.push('</body>', '</html>');
  return parts.join('\n');
}

function clearPreviewError() {
  if (dom.previewErrorBar) {
    dom.previewErrorBar.hidden = true;
  }
  if (dom.previewErrorText) {
    dom.previewErrorText.textContent = '';
  }
}

function showPreviewError(message, line = 0, column = 0) {
  if (!dom.previewErrorBar || !dom.previewErrorText) return;
  let detail = String(message || 'Script runtime error');
  if (line > 0) {
    detail += column > 0 ? ` (line ${line}, col ${column})` : ` (line ${line})`;
  }
  dom.previewErrorText.textContent = detail;
  dom.previewErrorBar.hidden = false;
}

function revokePreviewBlobUrl() {
  if (state.previewBlobUrl) {
    URL.revokeObjectURL(state.previewBlobUrl);
    state.previewBlobUrl = null;
  }
  state.currentPreviewId = null;
  if (dom.viewerPreviewIframe) {
    dom.viewerPreviewIframe.removeAttribute('srcdoc');
    dom.viewerPreviewIframe.src = 'about:blank';
  }
  if (dom.previewOpenTabBtn) {
    dom.previewOpenTabBtn.href = '#';
    dom.previewOpenTabBtn.setAttribute('aria-disabled', 'true');
  }
}

function cleanupLivePreview() {
  state.previewRenderSeq += 1;
  revokePreviewBlobUrl();
  clearPreviewError();
  if (dom.viewerPreviewLoading) {
    dom.viewerPreviewLoading.hidden = true;
  }
  if (dom.viewerPreviewEmpty) {
    dom.viewerPreviewEmpty.hidden = true;
  }
}

function getPreviewMaxWidth() {
  if (!dom.previewStage) return 1440;
  // Stage horizontal padding (24px) + left/right resize handles (36px)
  const available = Math.floor(dom.previewStage.clientWidth - 24 - 36);
  return Math.max(PREVIEW_MIN_WIDTH, available);
}

function updatePreviewWidthReadout(explicitWidth = null) {
  if (!dom.previewWidthReadout || !dom.previewFrameShell) return;

  const measured =
    typeof explicitWidth === 'number' && Number.isFinite(explicitWidth)
      ? Math.round(explicitWidth)
      : Math.round(dom.previewFrameShell.getBoundingClientRect().width);

  let label = '100%';
  if (state.previewViewport === 'desktop') {
    label = measured > 0 ? `100% · ${measured}px` : '100%';
  } else if (state.previewViewport === 'tablet') {
    label = `${measured > 0 ? measured : 768}px · Tablet`;
  } else if (state.previewViewport === 'mobile') {
    label = `${measured > 0 ? measured : 390}px · Mobile`;
  } else {
    const px = measured > 0 ? measured : state.previewCustomWidth || PREVIEW_MIN_WIDTH;
    label = `${px}px · Custom`;
  }

  dom.previewWidthReadout.textContent = label;
  dom.previewWidthReadout.classList.toggle('is-custom', state.previewViewport === 'custom');

  if (dom.previewDragBadge && measured > 0) {
    dom.previewDragBadge.textContent = `${measured}px`;
  }
}

function setPreviewViewport(mode) {
  const validModes = ['desktop', 'tablet', 'mobile'];
  const nextMode = validModes.includes(mode) ? mode : 'desktop';
  state.previewViewport = nextMode;
  state.previewCustomWidth = null;

  if (dom.previewFrameShell) {
    dom.previewFrameShell.style.width = '';
    dom.previewFrameShell.classList.remove('is-desktop', 'is-tablet', 'is-mobile');
    dom.previewFrameShell.classList.add(`is-${nextMode}`);
  }

  dom.viewerModal.querySelectorAll('[data-preview-viewport]').forEach((btn) => {
    const isActive = btn.getAttribute('data-preview-viewport') === nextMode;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
  });

  updatePreviewWidthReadout();
  window.requestAnimationFrame(() => updatePreviewWidthReadout());
  window.setTimeout(() => updatePreviewWidthReadout(), 230);
}

function setViewerFullscreen(enabled) {
  state.viewerFullscreen = Boolean(enabled);
  if (dom.viewerDialog) {
    dom.viewerDialog.classList.toggle('is-fullscreen', state.viewerFullscreen);
  }
  if (dom.viewerModal) {
    dom.viewerModal.classList.toggle('is-viewer-fullscreen', state.viewerFullscreen);
  }
  if (dom.viewerFullscreenBtn) {
    const label = state.viewerFullscreen ? 'Exit Fullscreen' : 'Expand to Fullscreen';
    dom.viewerFullscreenBtn.setAttribute('aria-label', label);
    dom.viewerFullscreenBtn.setAttribute('title', label);
    dom.viewerFullscreenBtn.setAttribute('aria-pressed', String(state.viewerFullscreen));
  }

  // Clamp custom preview width if exiting fullscreen made the stage narrower
  if (state.previewViewport === 'custom' && state.previewCustomWidth && dom.previewFrameShell) {
    window.setTimeout(() => {
      const maxWidth = getPreviewMaxWidth();
      if (state.previewCustomWidth > maxWidth) {
        state.previewCustomWidth = maxWidth;
        dom.previewFrameShell.style.width = `${maxWidth}px`;
      }
      updatePreviewWidthReadout();
    }, 240);
  } else if (state.activeViewerTab === 'preview') {
    window.requestAnimationFrame(() => updatePreviewWidthReadout());
    window.setTimeout(() => updatePreviewWidthReadout(), 240);
  }
}

function syncViewerLayoutMode() {
  const isPreview = state.activeViewerTab === 'preview';
  if (dom.viewerDialog) {
    dom.viewerDialog.classList.toggle('is-preview-mode', isPreview);
  }
  if (dom.viewerHeaderPathRow) {
    dom.viewerHeaderPathRow.hidden = !isPreview;
  }
  if (dom.viewerFileSubheader) {
    dom.viewerFileSubheader.hidden = isPreview;
  }
  if (dom.viewerTabsPreviewInfo) {
    dom.viewerTabsPreviewInfo.hidden = !isPreview;
  }
}

function startPreviewResize(event, handleEl) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  if (!dom.previewFrameShell || !dom.previewResizableWrap || !dom.previewStage) return;

  event.preventDefault();

  const side = handleEl.getAttribute('data-resize-side') === 'left' ? 'left' : 'right';
  const startX = event.clientX;
  const startWidth = Math.round(dom.previewFrameShell.getBoundingClientRect().width);
  const pointerId = event.pointerId;

  state.isResizingPreview = true;
  document.body.classList.add('is-resizing-preview');
  dom.previewResizableWrap.classList.add('is-dragging');
  handleEl.classList.add('is-active');

  if (typeof handleEl.setPointerCapture === 'function') {
    try {
      handleEl.setPointerCapture(pointerId);
    } catch {
      // Ignore synthetic pointer capture errors
    }
  }

  updatePreviewWidthReadout(startWidth);

  const onPointerMove = (moveEvent) => {
    const dx = moveEvent.clientX - startX;
    // Symmetrical resize around the centered preview container
    const delta = side === 'right' ? dx * 2 : -dx * 2;
    const maxWidth = getPreviewMaxWidth();
    const nextWidth = Math.max(PREVIEW_MIN_WIDTH, Math.min(maxWidth, Math.round(startWidth + delta)));

    state.previewViewport = 'custom';
    state.previewCustomWidth = nextWidth;

    dom.previewFrameShell.classList.remove('is-desktop', 'is-tablet', 'is-mobile');
    dom.previewFrameShell.style.width = `${nextWidth}px`;

    dom.viewerModal.querySelectorAll('[data-preview-viewport]').forEach((btn) => {
      btn.classList.remove('is-active');
      btn.setAttribute('aria-pressed', 'false');
    });

    updatePreviewWidthReadout(nextWidth);
  };

  const stopResize = () => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', stopResize);
    window.removeEventListener('pointercancel', stopResize);

    state.isResizingPreview = false;
    document.body.classList.remove('is-resizing-preview');
    dom.previewResizableWrap.classList.remove('is-dragging');
    handleEl.classList.remove('is-active');

    if (typeof handleEl.releasePointerCapture === 'function') {
      try {
        handleEl.releasePointerCapture(pointerId);
      } catch {
        // Ignore if already released
      }
    }
  };

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', stopResize);
  window.addEventListener('pointercancel', stopResize);
}

const previewFrameResizeObserver =
  typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => {
        if (
          !dom.viewerModal.hidden &&
          state.activeViewerTab === 'preview' &&
          !state.isResizingPreview &&
          dom.previewStage &&
          !dom.previewStage.hidden
        ) {
          updatePreviewWidthReadout();
        }
      })
    : null;

function handlePreviewErrorMessage(event) {
  const data = event?.data;
  if (!data || data.type !== 'shelfcode:preview-error') return;
  if (!state.currentPreviewId || data.previewId !== state.currentPreviewId) return;
  if (
    dom.viewerPreviewIframe?.contentWindow &&
    event.source !== dom.viewerPreviewIframe.contentWindow
  ) {
    return;
  }
  if (dom.viewerModal.hidden || state.activeViewerTab !== 'preview') return;

  showPreviewError(data.message, data.line, data.column);
}

async function renderLivePreviewForItem(item, { forceReload = false } = {}) {
  if (!item) return;

  const renderSeq = ++state.previewRenderSeq;

  syncViewerLayoutMode();
  dom.viewerLoadingState.hidden = true;
  dom.viewerCodeSurface.hidden = true;
  dom.viewerPreviewSurface.hidden = false;
  clearPreviewError();

  let codeObj = state.viewerLoadedCode;

  // Ensure all on-demand files (index.html, style.css, script.js) are fetched before rendering
  if (!codeObj || (forceReload && !item.isLegacy && !state.codeCache.has(getItemCacheKey(item)))) {
    dom.viewerPreviewLoading.hidden = false;
    dom.viewerPreviewEmpty.hidden = true;
    dom.previewStage.hidden = true;
    dom.previewReloadBtn.disabled = true;
    dom.previewOpenTabBtn.href = '#';
    dom.previewOpenTabBtn.setAttribute('aria-disabled', 'true');
    if (dom.viewerTabsPreviewInfo) {
      dom.viewerTabsPreviewInfo.textContent = 'Loading files for preview...';
    }

    try {
      codeObj = await loadItemCodeOnDemand(item, { force: forceReload });
      if (state.viewingItemId !== item.id) return;
      state.viewerLoadedCode = codeObj;
      state.isLoadingViewerCode = false;
      updateViewerTabsVisual(item, codeObj);
      updateViewerLeftMeta(item, codeObj);
    } catch (err) {
      if (
        renderSeq !== state.previewRenderSeq ||
        state.viewingItemId !== item.id ||
        state.activeViewerTab !== 'preview'
      ) {
        return;
      }
      dom.viewerPreviewLoading.hidden = true;
      dom.previewStage.hidden = true;
      dom.viewerPreviewEmpty.hidden = false;
      dom.viewerPreviewEmpty.textContent = `Could not load files for Live Preview: ${err.message}`;
      dom.previewReloadBtn.disabled = false;
      if (dom.viewerTabsPreviewInfo) {
        dom.viewerTabsPreviewInfo.textContent = 'Preview unavailable';
      }
      showToast('Preview load failed', err.message, 'error', 5500);
      return;
    }

    if (
      renderSeq !== state.previewRenderSeq ||
      state.viewingItemId !== item.id ||
      state.activeViewerTab !== 'preview'
    ) {
      return;
    }
  }

  if (renderSeq !== state.previewRenderSeq) return;
  dom.viewerPreviewLoading.hidden = true;

  // Extract ONLY html, css, js (never include notes.txt / other)
  const html = codeObj?.html || '';
  const css = codeObj?.css || '';
  const js = codeObj?.js || '';
  const hasPreviewableCode = Boolean(html.trim() || css.trim() || js.trim());

  if (!hasPreviewableCode) {
    revokePreviewBlobUrl();
    dom.previewStage.hidden = true;
    dom.viewerPreviewEmpty.textContent = 'No HTML, CSS, or JavaScript files available to preview.';
    dom.viewerPreviewEmpty.hidden = false;
    dom.previewReloadBtn.disabled = true;
    if (dom.viewerTabsPreviewInfo) {
      dom.viewerTabsPreviewInfo.textContent = 'Nothing to preview';
    }
    return;
  }

  const previewId = `prev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const previewDocument = buildPreviewDocument({ html, css, js }, previewId);
  const blob = new Blob([previewDocument], { type: 'text/html;charset=utf-8' });
  const nextBlobUrl = URL.createObjectURL(blob);

  // Revoke any previous preview Blob URL cleanly before assigning the new one
  revokePreviewBlobUrl();
  state.previewBlobUrl = nextBlobUrl;
  state.currentPreviewId = previewId;

  dom.viewerPreviewEmpty.hidden = true;
  dom.previewStage.hidden = false;
  dom.previewReloadBtn.disabled = false;

  if (state.previewViewport === 'custom' && state.previewCustomWidth) {
    const clamped = Math.max(
      PREVIEW_MIN_WIDTH,
      Math.min(getPreviewMaxWidth(), state.previewCustomWidth)
    );
    state.previewCustomWidth = clamped;
    dom.previewFrameShell.classList.remove('is-desktop', 'is-tablet', 'is-mobile');
    dom.previewFrameShell.style.width = `${clamped}px`;
    updatePreviewWidthReadout(clamped);
  } else {
    setPreviewViewport(state.previewViewport);
  }

  dom.viewerPreviewIframe.src = nextBlobUrl;
  dom.previewOpenTabBtn.href = nextBlobUrl;
  dom.previewOpenTabBtn.setAttribute('aria-disabled', 'false');

  const isFullDoc = /<!doctype\s+html/i.test(html) || /<html[\s>]/i.test(html);
  if (dom.viewerTabsPreviewInfo) {
    dom.viewerTabsPreviewInfo.textContent = isFullDoc
      ? 'Live Preview · Full HTML Document'
      : 'Live Preview · Combined HTML / CSS / JS';
  }
}

function switchViewerTab(tab) {
  const item = findLoadedItemById(state.viewingItemId);
  if (!item || !tab) return;
  state.viewerTabLockedByUser = true;
  state.activeViewerTab = tab;
  updateViewerTabsVisual(item, state.viewerLoadedCode);
  renderViewerActiveTab(item);
}

function getPreferredInitialTab(item, code = null) {
  if (code) {
    if (code.html.trim()) return 'html';
    if (code.css.trim()) return 'css';
    if (code.js.trim()) return 'js';
    if (code.other.trim()) return 'other';
  }
  if (item.files?.html) return 'html';
  if (item.files?.css) return 'css';
  if (item.files?.js) return 'js';
  if (item.files?.other) return 'other';
  return 'html';
}

async function openViewerModal(itemId) {
  const item = findLoadedItemById(itemId);
  if (!item) return;

  cleanupLivePreview();
  setViewerFullscreen(false);
  setPreviewViewport('desktop');

  state.viewingItemId = item.id;
  state.activeViewerTab = getPreferredInitialTab(item);
  state.viewerTabLockedByUser = false;
  state.viewerHasPreviewImage = false;
  state.viewerLoadedCode = null;
  state.isLoadingViewerCode = !item.isLegacy && !state.codeCache.has(getItemCacheKey(item));

  syncViewerLayoutMode();
  renderViewerHeaderAndImage(item);
  updateViewerTabsVisual(item, null);

  if (state.isLoadingViewerCode) {
    const slotInfo = CODE_FILE_SLOTS.find((s) => s.key === state.activeViewerTab);
    if (dom.viewerFileName) {
      dom.viewerFileName.textContent = slotInfo ? slotInfo.filename : 'index.html';
    }
    dom.viewerLoadingState.hidden = false;
    dom.viewerCodeSurface.hidden = true;
    dom.viewerPreviewSurface.hidden = true;
    dom.copyCodeBtn.disabled = true;
    dom.viewerCodeInfo.textContent = 'Loading...';
  }

  openModal(dom.viewerModal);

  try {
    const code = await loadItemCodeOnDemand(item);
    if (state.viewingItemId !== item.id) return;
    state.viewerLoadedCode = code;
    state.isLoadingViewerCode = false;
    if (!state.viewerTabLockedByUser) {
      state.activeViewerTab = getPreferredInitialTab(item, code);
    }
    updateViewerLeftMeta(item, code);
    updateViewerTabsVisual(item, code);
    renderViewerActiveTab(item);
  } catch (err) {
    if (state.viewingItemId !== item.id) return;
    state.isLoadingViewerCode = false;
    updateViewerLeftMeta(item, null);
    if (state.activeViewerTab === 'preview') {
      dom.viewerLoadingState.hidden = true;
      dom.viewerPreviewSurface.hidden = false;
      dom.viewerPreviewLoading.hidden = true;
      dom.previewStage.hidden = true;
      dom.viewerPreviewEmpty.hidden = false;
      dom.viewerPreviewEmpty.textContent = `Could not load files from GitHub: ${err.message}`;
    } else {
      dom.viewerLoadingState.hidden = true;
      dom.viewerCodeSurface.hidden = false;
      dom.viewerCodeEmpty.hidden = false;
      dom.viewerCodeFrame.hidden = true;
      dom.viewerCodeEmpty.textContent = `Could not load files from GitHub: ${err.message}`;
    }
    showToast('Failed to load code', err.message, 'error', 5500);
  }
}

function openImageLightbox() {
  if (!state.viewerHasPreviewImage || !state.viewerImageUrl || !dom.imageLightboxModal) return;
  const item = findLoadedItemById(state.viewingItemId);
  dom.lightboxTitle.textContent = item ? `${item.title} — Preview` : 'Preview Image';
  dom.lightboxMeta.textContent = state.viewerImageDimensions || '';
  dom.lightboxImage.alt = dom.viewerImage.alt || 'Full-size preview';
  dom.lightboxImage.src = state.viewerImageUrl;
  openModal(dom.imageLightboxModal);
}

function closeImageLightbox() {
  if (!dom.imageLightboxModal || dom.imageLightboxModal.hidden) return;
  closeModal(dom.imageLightboxModal);
  if (dom.lightboxImage) {
    dom.lightboxImage.src = '';
  }
}

function setViewerSnapshotState(hasImage) {
  state.viewerHasPreviewImage = Boolean(hasImage);
  if (dom.viewerSnapshotMedia) {
    dom.viewerSnapshotMedia.hidden = !state.viewerHasPreviewImage;
  }
  if (dom.viewerSnapshotEmpty) {
    dom.viewerSnapshotEmpty.hidden = state.viewerHasPreviewImage;
  }
  if (dom.viewerSnapshotStatus) {
    dom.viewerSnapshotStatus.className = `viewer-snapshot-status ${
      state.viewerHasPreviewImage ? 'is-active' : 'is-empty'
    }`;
    dom.viewerSnapshotStatus.textContent = state.viewerHasPreviewImage
      ? '• Active'
      : 'No Snapshot';
  }
}

function updateViewerLeftMeta(item, code = state.viewerLoadedCode) {
  if (!dom.viewerLeftMeta || !item) return;

  dom.viewerLeftMeta.textContent = '';

  const typeLabel = item.type === 'page' ? 'Full Page' : 'UI Section';
  const lastDate = formatDate(item.updatedAt || item.createdAt);

  let sizeText = 'Loading...';
  if (code) {
    const totalChars =
      (code.html || '').length +
      (code.css || '').length +
      (code.js || '').length +
      (code.other || '').length;
    sizeText = `${totalChars.toLocaleString()} chars`;
  } else if (item.isLegacy && item.legacyCode) {
    const totalChars =
      (item.legacyCode.html || '').length +
      (item.legacyCode.css || '').length +
      (item.legacyCode.js || '').length +
      (item.legacyCode.other || '').length;
    sizeText = `${totalChars.toLocaleString()} chars`;
  } else if (!state.isLoadingViewerCode) {
    sizeText = '—';
  }

  const segments = [
    ['Type:', typeLabel],
    ['Size:', sizeText],
    ['Last commit:', lastDate],
  ];

  segments.forEach(([label, value], index) => {
    if (index > 0) {
      const sep = document.createElement('span');
      sep.setAttribute('aria-hidden', 'true');
      sep.textContent = '·';
      dom.viewerLeftMeta.appendChild(sep);
    }
    const wrap = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = `${label} `;
    wrap.appendChild(strong);
    wrap.appendChild(document.createTextNode(value));
    dom.viewerLeftMeta.appendChild(wrap);
  });
}

function renderViewerEmptyFiles(item) {
  if (!dom.viewerEmptyFilesList) return;
  dom.viewerEmptyFilesList.textContent = '';

  const activeSlots = CODE_FILE_SLOTS.filter((slot) => Boolean(item.files?.[slot.key]));
  if (activeSlots.length === 0) {
    const fallback = document.createElement('span');
    fallback.className = 'viewer-empty-file-pill';
    fallback.textContent = item.isLegacy ? 'legacy inline code' : 'No code files';
    dom.viewerEmptyFilesList.appendChild(fallback);
    return;
  }

  activeSlots.forEach((slot) => {
    const chip = document.createElement('span');
    chip.className = 'viewer-empty-file-pill';
    chip.textContent = item.files[slot.key];
    dom.viewerEmptyFilesList.appendChild(chip);
  });
}

function renderViewerHeaderAndImage(item) {
  const isPage = item.type === 'page';
  dom.viewerTitle.textContent = item.title;

  dom.viewerTypeBadge.textContent = INDEX_TYPES[item.type]?.label || 'Section';
  dom.viewerTypeBadge.className = `item-badge ${isPage ? 'item-badge-page' : 'item-badge-section'}`;
  dom.viewerCategoryBadge.textContent = normalizeCategoryName(item.category);

  const folderDisplay = item.folderPath
    ? `${item.folderPath}/`
    : 'Legacy inline entry (edit & save to migrate)';
  dom.viewerFolderPath.textContent = folderDisplay;
  dom.viewerFolderPath.title = folderDisplay;
  if (dom.viewerHeaderFolderPath) {
    dom.viewerHeaderFolderPath.textContent = folderDisplay;
    dom.viewerHeaderFolderPath.title = folderDisplay;
  }
  const canCopyPath = Boolean(item.folderPath);
  if (dom.viewerCopyPathBtn) dom.viewerCopyPathBtn.disabled = !canCopyPath;
  if (dom.viewerHeaderCopyPathBtn) dom.viewerHeaderCopyPathBtn.disabled = !canCopyPath;

  dom.viewerMeta.textContent = '';
  const dateNode = document.createElement('span');
  dateNode.className = 'tabular-nums';
  dateNode.textContent = `Saved ${formatDate(item.createdAt)}`;
  dom.viewerMeta.appendChild(dateNode);

  if (item.tags.length > 0) {
    const sep = document.createElement('span');
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';
    dom.viewerMeta.appendChild(sep);

    const tagsNode = document.createElement('span');
    tagsNode.textContent = item.tags.join(', ');
    dom.viewerMeta.appendChild(tagsNode);
  }

  renderViewerEmptyFiles(item);
  updateViewerLeftMeta(item, state.viewerLoadedCode);

  const hasImage = Boolean(getItemImageRepoPath(item) || item.legacyImageUrl);
  state.viewerImageUrl = '';
  state.viewerImageDimensions = '';
  setViewerSnapshotState(false);
  dom.viewerImage.src = '';
  if (dom.viewerSnapshotViewport) {
    dom.viewerSnapshotViewport.scrollTop = 0;
  }

  if (hasImage) {
    resolveItemImageObjectUrl(item).then((url) => {
      if (!url || state.viewingItemId !== item.id) return;
      dom.viewerImage.alt = `${item.title} preview`;
      dom.viewerImage.onload = () => {
        if (state.viewingItemId !== item.id) return;
        const w = dom.viewerImage.naturalWidth || 0;
        const h = dom.viewerImage.naturalHeight || 0;
        state.viewerImageDimensions = w && h ? `${w} × ${h} px` : '';
        state.viewerImageUrl = url;
        setViewerSnapshotState(true);
        if (dom.viewerSnapshotViewport) {
          dom.viewerSnapshotViewport.scrollTop = 0;
        }
      };
      dom.viewerImage.onerror = () => {
        state.viewerImageUrl = '';
        state.viewerImageDimensions = '';
        setViewerSnapshotState(false);
      };
      dom.viewerImage.src = url;
    });
  }
}

function updateViewerTabsVisual(item, code) {
  const tabButtons = dom.viewerModal.querySelectorAll('[data-viewer-tab]');
  tabButtons.forEach((btn) => {
    const key = btn.getAttribute('data-viewer-tab');
    const isActive = key === state.activeViewerTab;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', String(isActive));

    if (key === 'preview') {
      const hasPreviewable = code
        ? Boolean(code.html.trim() || code.css.trim() || code.js.trim())
        : Boolean(item.files?.html || item.files?.css || item.files?.js);
      btn.classList.toggle('is-empty', !hasPreviewable);
    } else {
      const hasContent = code ? Boolean((code[key] || '').trim()) : Boolean(item.files?.[key]);
      btn.classList.toggle('is-empty', !hasContent);
    }
  });
}

function renderViewerContent(item) {
  renderViewerHeaderAndImage(item);
  updateViewerTabsVisual(item, state.viewerLoadedCode);
  renderViewerActiveTab(item);
}

function renderViewerActiveTab(item) {
  const tab = state.activeViewerTab;

  if (tab === 'preview') {
    renderLivePreviewForItem(item);
    return;
  }

  // Leaving Live Preview: release Blob URL, clear error bar, restore 2-column code layout
  cleanupLivePreview();
  dom.viewerPreviewSurface.hidden = true;
  syncViewerLayoutMode();

  const slotInfo = CODE_FILE_SLOTS.find((s) => s.key === tab);
  if (dom.viewerFileName) {
    dom.viewerFileName.textContent = slotInfo ? slotInfo.filename : 'index.html';
  }

  if (state.isLoadingViewerCode || !state.viewerLoadedCode) {
    dom.viewerLoadingState.hidden = false;
    dom.viewerCodeSurface.hidden = true;
    dom.copyCodeBtn.disabled = true;
    dom.viewerCodeInfo.textContent = 'Loading...';
    return;
  }

  dom.viewerLoadingState.hidden = true;
  dom.viewerCodeSurface.hidden = false;

  const codeObj = state.viewerLoadedCode;
  const code = codeObj[tab] || '';
  if (!code.trim()) {
    dom.viewerCodeEmpty.textContent = 'No code saved in this file.';
    dom.viewerCodeEmpty.hidden = false;
    dom.viewerCodeFrame.hidden = true;
    dom.viewerCodeInfo.textContent = 'Empty';
    dom.copyCodeBtn.disabled = true;
    return;
  }

  dom.viewerCodeEmpty.hidden = true;
  dom.viewerCodeFrame.hidden = false;
  dom.copyCodeBtn.disabled = false;

  const lines = code.split(/\r\n|\r|\n/);
  dom.viewerCodeInfo.textContent = `${lines.length.toLocaleString()} ${
    lines.length === 1 ? 'line' : 'lines'
  } · ${code.length.toLocaleString()} chars · UTF-8`;
  dom.viewerLineNumbers.textContent = lines.map((_, idx) => idx + 1).join('\n');
  dom.viewerCodeContent.textContent = code;
  dom.viewerCodeSurface.scrollTop = 0;
}

async function copyTextToClipboard(text) {
  if (!text) return false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  const tempTextarea = document.createElement('textarea');
  tempTextarea.value = text;
  tempTextarea.style.position = 'fixed';
  tempTextarea.style.opacity = '0';
  document.body.appendChild(tempTextarea);
  tempTextarea.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  tempTextarea.remove();
  return copied;
}

async function copyViewerGitHubPath(triggerBtn) {
  const item = findLoadedItemById(state.viewingItemId);
  if (!item?.folderPath) return;

  const pathText = `${item.folderPath}/`;
  const copied = await copyTextToClipboard(pathText);
  if (copied) {
    if (triggerBtn) {
      triggerBtn.classList.add('is-copied');
      window.setTimeout(() => {
        triggerBtn.classList.remove('is-copied');
      }, 1800);
    }
    showToast('GitHub path copied', pathText, 'success', 2400);
  } else {
    showToast('Copy failed', 'Clipboard access was blocked by the browser.', 'error');
  }
}

async function copyCurrentViewerCode() {
  if (!state.viewerLoadedCode) return;
  const code = state.viewerLoadedCode[state.activeViewerTab] || '';
  if (!code.trim()) return;

  const copied = await copyTextToClipboard(code);
  if (copied) {
    const originalLabel = dom.copyCodeBtnLabel.textContent;
    dom.copyCodeBtnLabel.textContent = 'Copied';
    showToast(
      'Code copied',
      `Copied ${state.activeViewerTab.toUpperCase()} code to clipboard.`,
      'success',
      2400
    );
    window.setTimeout(() => {
      dom.copyCodeBtnLabel.textContent = originalLabel;
    }, 1800);
  } else {
    showToast('Copy failed', 'Clipboard access was blocked by the browser.', 'error');
  }
}

/* ============================================================================
   Delete Item Flow (Folder Cleanup -> Type Index -> Manifest -> Cache)
   ============================================================================ */

function openDeleteModal(itemId) {
  if (!ensureWriteAccessOrPrompt()) return;

  const item = findLoadedItemById(itemId);
  if (!item) return;

  state.pendingDeleteId = item.id;
  dom.deleteSectionName.textContent = item.title;
  dom.deleteFolderPath.textContent = item.folderPath
    ? `${item.folderPath}/`
    : 'data.json (legacy entry)';
  openModal(dom.deleteModal);
}

async function handleConfirmDelete() {
  if (!state.pendingDeleteId || state.isSaving) return;
  if (!ensureWriteAccessOrPrompt()) return;

  const targetId = state.pendingDeleteId;
  const targetItem = findLoadedItemById(targetId);
  const title = targetItem ? targetItem.title : 'item';
  const type = targetItem ? targetItem.type : 'section';

  const spinner = dom.confirmDeleteBtn.querySelector('.btn-spinner');
  const label = dom.confirmDeleteBtn.querySelector('.btn-label');

  state.isSaving = true;
  dom.confirmDeleteBtn.disabled = true;
  if (spinner) spinner.hidden = false;
  setSyncIndicator(true);

  try {
    // Step 1: Delete every file inside the item's GitHub folder
    if (targetItem?.folderPath) {
      if (label) label.textContent = 'Deleting Files...';
      await deleteGitHubFolderContents(
        targetItem.folderPath,
        `Delete ${type}: ${title}`,
        state.config
      );
      if (targetItem.files?.image) {
        invalidateImageCachePath(`${targetItem.folderPath}/${targetItem.files.image}`);
      }
    } else if (targetItem?.legacyImagePath) {
      if (label) label.textContent = 'Deleting Image...';
      await deleteGitHubFile(
        targetItem.legacyImagePath,
        `Delete legacy image for ${title}`,
        null,
        state.config
      );
      invalidateImageCachePath(targetItem.legacyImagePath);
    }

    // Step 2: Update type index & manifest (or legacy data.json if not migrated yet)
    const nowIso = new Date().toISOString();
    const latestManifestRes = await fetchManifestFromGitHub(state.config);

    if (latestManifestRes.isLegacy && latestManifestRes.legacyItemsByType) {
      if (label) label.textContent = 'Updating data.json...';
      const remaining = [
        ...(latestManifestRes.legacyItemsByType.section || []),
        ...(latestManifestRes.legacyItemsByType.page || []),
      ].filter((it) => it.id !== targetId);

      const legacyPayload = {
        version: 2,
        customCategories: latestManifestRes.manifest.customCategories,
        items: remaining.map(serializeItemForIndex),
      };
      const freshMeta = await fetchGitHubFileRaw(MANIFEST_FILE_PATH, state.config);
      const newSha = await putGitHubBase64File(
        MANIFEST_FILE_PATH,
        encodeBase64UTF8(`${JSON.stringify(legacyPayload, null, 2)}\n`),
        `Delete ${type}: ${title}`,
        freshMeta?.sha || latestManifestRes.sha,
        state.config
      );

      const byType = createEmptyTypeMap(() => []);
      remaining.forEach((it) => byType[it.type].push(it));
      state.itemsByType = byType;
      state.manifestSha = newSha;
      state.manifest.updatedAt = nowIso;
      INDEX_TYPE_KEYS.forEach((k) => {
        state.manifest.indexes[k].count = byType[k].length;
        state.manifest.indexes[k].updatedAt = nowIso;
        state.indexSyncedTimestamps[k] = nowIso;
        writeCachedTypeIndex(k, byType[k], nowIso, state.config);
      });
      writeCachedManifest(state.manifest, true, state.config);
    } else {
      if (label) label.textContent = `Updating ${INDEX_TYPES[type].indexPath}...`;
      const typeIndexRes = await fetchTypeIndexFromGitHub(type, state.config);
      const updatedTypeItems = typeIndexRes.items.filter((it) => it.id !== targetId);

      const newIdxSha = await commitTypeIndexToGitHub(
        type,
        updatedTypeItems,
        typeIndexRes.sha,
        `Delete ${type}: ${title}`,
        state.config
      );

      if (label) label.textContent = 'Updating data.json...';
      const nextManifest = normalizeManifestObject(latestManifestRes.manifest);
      nextManifest.updatedAt = nowIso;
      nextManifest.indexes[type] = {
        path: INDEX_TYPES[type].indexPath,
        count: updatedTypeItems.length,
        updatedAt: nowIso,
      };

      const freshManifestMeta = await fetchGitHubFileRaw(MANIFEST_FILE_PATH, state.config);
      const newManifestSha = await commitManifestToGitHub(
        nextManifest,
        freshManifestMeta?.sha || latestManifestRes.sha,
        `Delete ${type}: ${title}`,
        state.config
      );

      state.itemsByType[type] = updatedTypeItems;
      state.indexShas[type] = newIdxSha;
      state.loadedTypes.add(type);
      state.indexSyncedTimestamps[type] = nowIso;
      state.manifest = nextManifest;
      state.manifestSha = newManifestSha;
      writeCachedTypeIndex(type, updatedTypeItems, nowIso, state.config);
      writeCachedManifest(nextManifest, false, state.config);
    }

    state.syncStatus = 'synced';
    state.pendingDeleteId = null;
    if (targetItem) {
      state.codeCache.delete(getItemCacheKey(targetItem));
    }

    closeModal(dom.deleteModal);
    if (state.viewingItemId === targetId) {
      state.viewingItemId = null;
      state.viewerLoadedCode = null;
      cleanupLivePreview();
      setViewerFullscreen(false);
      closeModal(dom.viewerModal);
    }

    renderAll();
    showToast(
      'Item deleted',
      `Removed "${title}" and cleaned up its GitHub folder.`,
      'success'
    );
  } catch (err) {
    showToast('Delete failed', err.message, 'error', 6000);
  } finally {
    state.isSaving = false;
    dom.confirmDeleteBtn.disabled = false;
    if (spinner) spinner.hidden = true;
    if (label) label.textContent = 'Delete from GitHub';
    setSyncIndicator(false);
  }
}

/* ============================================================================
   Event Listeners & Initialization
   ============================================================================ */

function bindCodeTextareaHelpers() {
  [dom.sectionHtml, dom.sectionCss, dom.sectionJs, dom.sectionOther].forEach((textarea) => {
    textarea.addEventListener('input', updateAllCodeCounters);

    textarea.addEventListener('keydown', (event) => {
      if (event.key === 'Tab') {
        event.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const value = textarea.value;
        textarea.value = `${value.slice(0, start)}  ${value.slice(end)}`;
        textarea.selectionStart = start + 2;
        textarea.selectionEnd = start + 2;
        updateAllCodeCounters();
      }
    });
  });
}

function bindEvents() {
  // Mobile Sidebar
  dom.openSidebarBtn.addEventListener('click', openMobileSidebar);
  dom.closeSidebarBtn.addEventListener('click', closeMobileSidebar);
  dom.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

  // Brand Reset
  dom.brandResetLink.addEventListener('click', (e) => {
    e.preventDefault();
    resetFilters();
    setActiveView('all');
  });

  // 3-View Sidebar Navigation (Lazy-Loads Per View)
  dom.navAllItemsBtn.addEventListener('click', () => setActiveView('all'));
  dom.navSectionsBtn.addEventListener('click', () => setActiveView('section'));
  dom.navPagesBtn.addEventListener('click', () => setActiveView('page'));

  // Primary Action Triggers
  dom.navAddItemBtn.addEventListener('click', openAddItemModal);
  dom.headerAddItemBtn.addEventListener('click', openAddItemModal);
  dom.emptyPrimaryActionBtn.addEventListener('click', openAddItemModal);

  dom.navSettingsBtn.addEventListener('click', openSettingsModal);
  dom.sidebarConfigBtn.addEventListener('click', openSettingsModal);
  dom.setupOpenSettingsBtn.addEventListener('click', openSettingsModal);
  dom.errorSettingsBtn.addEventListener('click', openSettingsModal);

  // Manual Sync (Force bypasses browser cache & clears stale code/image caches)
  dom.refreshBtn.addEventListener('click', () => loadLibrary({ force: true, silent: false }));
  dom.errorRetryBtn.addEventListener('click', () => loadLibrary({ force: true, silent: false }));

  // Dark / Light Theme Switcher (UI chrome only — never touches Live Preview iframe)
  if (dom.themeToggleBtn) {
    dom.themeToggleBtn.addEventListener('click', toggleTheme);
  }
  window.addEventListener('storage', (e) => {
    if (e.key === THEME_STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
      applyTheme(e.newValue, { persist: false });
    }
  });

  // One-Click Legacy Migration
  dom.migrateNowBtn.addEventListener('click', handleMigrateLegacyLibrary);

  // Combined Search, Category, Tag & Sort Filters
  dom.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderAll();
  });

  dom.clearSearchBtn.addEventListener('click', () => {
    state.searchQuery = '';
    dom.searchInput.value = '';
    dom.searchInput.focus();
    renderAll();
  });

  dom.categoryFilterSelect.addEventListener('change', (e) => {
    state.activeCategory = e.target.value;
    renderAll();
  });

  dom.sortSelect.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    renderAll();
  });

  dom.clearTagFilterBtn.addEventListener('click', () => {
    state.activeTag = null;
    renderAll();
  });

  dom.emptyResetFiltersBtn.addEventListener('click', resetFilters);

  // Settings Modal
  dom.settingsForm.addEventListener('submit', handleSaveSettings);
  dom.testConnectionBtn.addEventListener('click', handleTestConnection);
  dom.clearSettingsBtn.addEventListener('click', handleClearSettings);

  dom.toggleTokenVisibilityBtn.addEventListener('click', () => {
    const isHidden = dom.ghToken.type === 'password';
    dom.ghToken.type = isHidden ? 'text' : 'password';
    dom.toggleTokenVisibilityBtn.textContent = isHidden ? 'Hide' : 'Show';
    dom.toggleTokenVisibilityBtn.setAttribute('aria-label', isHidden ? 'Hide token' : 'Show token');
  });

  // Add / Edit Item Form
  dom.typeToggleSection.addEventListener('click', () => setFormItemType('section', false));
  dom.typeTogglePage.addEventListener('click', () => setFormItemType('page', false));

  dom.sectionTitle.addEventListener('input', updateTargetFolderPreview);
  dom.sectionCategory.addEventListener('change', handleCategoryDropdownChange);
  dom.addCustomCategoryBtn.addEventListener('click', handleAddCustomCategory);
  dom.cancelCustomCategoryBtn.addEventListener('click', handleCancelCustomCategory);
  dom.customCategoryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddCustomCategory();
    }
  });

  dom.sectionForm.addEventListener('submit', handleSectionFormSubmit);

  dom.sectionImageInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) {
      handleSelectedImageFile(file, { source: 'picker' });
    }
  });

  ['dragenter', 'dragover'].forEach((evtName) => {
    dom.imageDropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      dom.imageDropzone.classList.add('is-dragover');
    });
  });

  ['dragleave', 'drop'].forEach((evtName) => {
    dom.imageDropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      dom.imageDropzone.classList.remove('is-dragover');
    });
  });

  dom.imageDropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleSelectedImageFile(file, { source: 'drop' });
    }
  });

  // Global Ctrl+V / Cmd+V screenshot paste while Add/Edit modal is open
  document.addEventListener('paste', handleFormModalPaste);

  dom.removeImageBtn.addEventListener('click', () => {
    clearSelectedImageAsset();
    state.removeExistingImage = true;
    state.existingImagePath = '';
    state.existingImageUrl = '';
    state.existingImageFilename = '';
    dom.sectionImageInput.value = '';
    dom.imagePreviewBox.hidden = true;
    dom.imagePreviewImg.src = '';
    dom.imagePreviewName.textContent = '';
    if (dom.imagePreviewSub) {
      dom.imagePreviewSub.textContent = '';
      dom.imagePreviewSub.hidden = true;
    }
    dom.uploadDropzoneLabel.textContent = DEFAULT_UPLOAD_DROPZONE_TEXT;
  });

  bindCodeTextareaHelpers();

  // Viewer Modal & Live Preview Controls
  dom.viewerModal.querySelectorAll('[data-viewer-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-viewer-tab');
      switchViewerTab(tab);
    });
  });

  dom.viewerModal.querySelectorAll('[data-preview-viewport]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-preview-viewport');
      setPreviewViewport(mode);
    });
  });

  // Mouse-Resizable Preview Handles (Left & Right Edges)
  [dom.previewResizeLeft, dom.previewResizeRight].forEach((handleEl) => {
    if (!handleEl) return;
    handleEl.addEventListener('pointerdown', (e) => startPreviewResize(e, handleEl));
    handleEl.addEventListener('dblclick', () => setPreviewViewport('desktop'));
  });

  if (previewFrameResizeObserver && dom.previewFrameShell) {
    previewFrameResizeObserver.observe(dom.previewFrameShell);
  }

  dom.previewReloadBtn.addEventListener('click', () => {
    const item = findLoadedItemById(state.viewingItemId);
    if (!item) return;
    renderLivePreviewForItem(item, { forceReload: true });
  });

  dom.previewOpenTabBtn.addEventListener('click', (e) => {
    if (
      !state.previewBlobUrl ||
      dom.previewOpenTabBtn.getAttribute('aria-disabled') === 'true'
    ) {
      e.preventDefault();
    }
  });

  dom.dismissPreviewErrorBtn.addEventListener('click', clearPreviewError);

  window.addEventListener('message', handlePreviewErrorMessage);

  dom.copyCodeBtn.addEventListener('click', copyCurrentViewerCode);

  if (dom.viewerCopyPathBtn) {
    dom.viewerCopyPathBtn.addEventListener('click', () =>
      copyViewerGitHubPath(dom.viewerCopyPathBtn)
    );
  }
  if (dom.viewerHeaderCopyPathBtn) {
    dom.viewerHeaderCopyPathBtn.addEventListener('click', () =>
      copyViewerGitHubPath(dom.viewerHeaderCopyPathBtn)
    );
  }

  if (dom.viewerFullscreenBtn) {
    dom.viewerFullscreenBtn.addEventListener('click', () => {
      setViewerFullscreen(!state.viewerFullscreen);
    });
  }

  dom.viewerEditBtn.addEventListener('click', () => {
    if (state.viewingItemId) {
      openEditItemModal(state.viewingItemId);
    }
  });

  dom.viewerDeleteBtn.addEventListener('click', () => {
    if (state.viewingItemId) {
      openDeleteModal(state.viewingItemId);
    }
  });

  // Left Column Snapshot Actions & Click-to-Zoom Lightbox
  if (dom.viewerImageTrigger) {
    dom.viewerImageTrigger.addEventListener('click', openImageLightbox);
  }
  if (dom.viewerImageZoomBtn) {
    dom.viewerImageZoomBtn.addEventListener('click', openImageLightbox);
  }
  if (dom.viewerOpenLiveBtn) {
    dom.viewerOpenLiveBtn.addEventListener('click', () => switchViewerTab('preview'));
  }
  if (dom.viewerLaunchLiveBtn) {
    dom.viewerLaunchLiveBtn.addEventListener('click', () => switchViewerTab('preview'));
  }
  if (dom.viewerAddSnapshotBtn) {
    dom.viewerAddSnapshotBtn.addEventListener('click', () => {
      if (state.viewingItemId) {
        openEditItemModal(state.viewingItemId);
      }
    });
  }
  if (dom.closeLightboxBtn) {
    dom.closeLightboxBtn.addEventListener('click', closeImageLightbox);
  }
  if (dom.imageLightboxModal) {
    dom.imageLightboxModal.addEventListener('click', (e) => {
      if (e.target === dom.imageLightboxModal) {
        closeImageLightbox();
      }
    });
  }

  // Delete Confirmation
  dom.confirmDeleteBtn.addEventListener('click', handleConfirmDelete);

  // Modal Close Controls
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isSaving || state.isMigrating) return;
      const modalId = btn.getAttribute('data-close-modal');
      const modalEl = modalId ? document.getElementById(modalId) : null;
      if (modalEl) {
        if (modalEl === dom.viewerModal) {
          closeImageLightbox();
          cleanupLivePreview();
          setViewerFullscreen(false);
          state.viewingItemId = null;
          state.viewerLoadedCode = null;
        }
        closeModal(modalEl);
      }
    });
  });

  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay && !state.isSaving && !state.isMigrating) {
        if (overlay === dom.viewerModal) {
          closeImageLightbox();
          cleanupLivePreview();
          setViewerFullscreen(false);
          state.viewingItemId = null;
          state.viewerLoadedCode = null;
        }
        closeModal(overlay);
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !state.isSaving && !state.isMigrating) {
      if (dom.imageLightboxModal && !dom.imageLightboxModal.hidden) {
        closeImageLightbox();
        return;
      }
      cleanupLivePreview();
      setViewerFullscreen(false);
      state.viewingItemId = null;
      state.viewerLoadedCode = null;
      closeAllModals();
      closeMobileSidebar();
    }
  });
}

function applyTheme(theme, { persist = true } = {}) {
  const nextTheme = theme === 'light' ? 'light' : 'dark';
  state.theme = nextTheme;
  document.documentElement.setAttribute('data-theme', nextTheme);

  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage quota / privacy errors
    }
  }

  if (dom.themeToggleBtn) {
    const label = nextTheme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode';
    dom.themeToggleBtn.setAttribute('aria-label', label);
    dom.themeToggleBtn.setAttribute('title', label);
    dom.themeToggleBtn.setAttribute('aria-pressed', String(nextTheme === 'light'));
  }
}

function toggleTheme() {
  applyTheme(state.theme === 'light' ? 'dark' : 'light');
}

function init() {
  applyTheme(state.theme, { persist: false });
  bindEvents();
  renderAll();
  if (hasRepoConfig()) {
    loadLibrary({ force: false, silent: true });
  }
}

init();
