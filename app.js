/**
 * ShelfCode — Zero-Dependency GitHub Sections & Pages Code Library CMS
 * Manifest (data.json) + Type-Wise Split JSON Sharded Index Architecture
 * Pure Vanilla JavaScript (ES Module), ready for static hosting on Cloudflare Pages.
 */

const STORAGE_KEY = 'shelfcode_github_config';
const WORKSPACES_STORAGE_KEY = 'shelfcode_workspaces';
const ACTIVE_WORKSPACE_STORAGE_KEY = 'shelfcode_active_workspace_id';
const VIEW_STORAGE_KEY = 'shelfcode_active_view';
const THEME_STORAGE_KEY = 'shelfcode_theme';
const PAGE_SIZE_STORAGE_KEY = 'shelfcode_page_size';
const IMAGE_COMPRESSION_PREFS_STORAGE_KEY = 'shelfcode_image_compression_prefs';
const VALID_PAGE_SIZES = [24, 48, 96];
const DEFAULT_PAGE_SIZE = 48;
const CACHE_PREFIX = 'shelfcode_cache::';
const MANIFEST_FILE_PATH = 'data.json';
const MANIFEST_SCHEMA_VERSION = 2;
const TRASH_INDEX_PATH = 'trash/index.json';
const TRASH_RETENTION_DAYS = 30;
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const TRASH_EARLY_WARN_MS = 3 * 24 * 60 * 60 * 1000;
const TRASH_GRACE_MS = 60 * 60 * 1000; // 1-hour safety window
const BIN_GRACE_STORAGE_PREFIX = 'shelfcode_bin_grace_';
const GITHUB_API_BASE = 'https://api.github.com';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_ZIP_BYTES = 25 * 1024 * 1024; // 25 MB (26214400 bytes)
const REPO_SIZE_TARGET_KB = 1.5 * 1024 * 1024; // 1.5 GB soft target in KB (1572864)
const REPO_SIZE_WARN_KB = 700 * 1024; // 700 MB in KB
const REPO_SIZE_DANGER_KB = Math.round(1.2 * 1024 * 1024); // 1.2 GB in KB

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
const DEFAULT_ZIP_DROPZONE_TEXT = 'Click or drag & drop a .zip archive here (max 25 MB)';

const DEFAULT_CATEGORY = 'Uncategorized';
const ADD_NEW_CATEGORY_VALUE = '__add_new__';

const WORKSPACE_MODES = {
  'code-both': {
    key: 'code-both',
    label: 'Sections & Pages',
    badgeLabel: 'Code',
    allowedTypes: ['section', 'page'],
    defaultView: 'all',
    addLabel: 'Add Item',
    navAddLabel: 'New Item',
  },
  'code-sections': {
    key: 'code-sections',
    label: 'Sections Only',
    badgeLabel: 'Sections',
    allowedTypes: ['section'],
    defaultView: 'section',
    addLabel: 'Add Section',
    navAddLabel: 'New Section',
  },
  'code-pages': {
    key: 'code-pages',
    label: 'Pages Only',
    badgeLabel: 'Pages',
    allowedTypes: ['page'],
    defaultView: 'page',
    addLabel: 'Add Page',
    navAddLabel: 'New Page',
  },
  'zip-vault': {
    key: 'zip-vault',
    label: 'ZIP / Theme Vault',
    badgeLabel: 'ZIP Vault',
    allowedTypes: ['archive'],
    defaultView: 'archive',
    addLabel: 'Add Archive',
    navAddLabel: 'New Archive',
  },
};

/**
 * Extensible Type Registry — supports Sections, Pages, and ZIP Archives.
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
  archive: {
    key: 'archive',
    label: 'Archive',
    pluralLabel: 'Archives',
    folderRoot: 'archives',
    indexPath: 'archives/index.json',
    defaultCategories: [
      'WordPress Theme',
      'WordPress Plugin',
      'HTML Template',
      'Blogger Theme',
      'Script / Tool Pack',
      'UI Kit / Assets',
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
  indexes.trash = {
    path: TRASH_INDEX_PATH,
    count: 0,
    updatedAt: timestamp,
  };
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

function loadSavedPageSize() {
  try {
    const raw = Number(localStorage.getItem(PAGE_SIZE_STORAGE_KEY));
    if (VALID_PAGE_SIZES.includes(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_PAGE_SIZE;
}

function savePageSize(size) {
  const valid = VALID_PAGE_SIZES.includes(Number(size)) ? Number(size) : DEFAULT_PAGE_SIZE;
  try {
    localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(valid));
  } catch {
    // Ignore storage errors
  }
  return valid;
}

/* ============================================================================
   Application State
   ============================================================================ */

const INITIAL_PAGE_SIZE = loadSavedPageSize();

const state = {
  theme: loadSavedTheme(),
  workspaces: [],
  activeWorkspaceId: null,
  workspaceSwitcherOpen: false,
  editingWorkspaceId: null,
  repoSizeKB: null,
  repoSizeLoading: false,

  config: { owner: '', repo: '', branch: 'main', token: '' },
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

  // 30-Day Recycle Bin & 1-Hour Grace Period Auto-Purge
  trashItems: [],
  trashSha: null,
  trashSyncedTimestamp: null,
  trashLoaded: false,
  trashLoading: false,
  settingsBinSearch: '',
  settingsBinCategory: 'all',
  emergencyPopupDismissedNamespaces: new Set(),
  reopenSettingsTrashAfterViewer: false,
  returnToEmergencyModalOnCancel: false,
  isAutoPurgingBin: false,
  binAutoPurgeBackoffUntil: 0,

  isManifestLoading: false,
  isSaving: false,
  syncStatus: 'idle', // 'idle' | 'cached' | 'syncing' | 'synced' | 'error'

  // Filters, Sorting & Pagination
  activeView: loadSavedView(), // 'all' | 'section' | 'page' | 'archive'
  activeSettingsTab: 'workspaces', // 'workspaces' | 'recycle-bin' | 'storage' | 'preferences'
  activeCategory: 'all',
  searchQuery: '',
  activeTag: null,
  sortBy: 'newest',
  pageSize: INITIAL_PAGE_SIZE,
  visibleCount: INITIAL_PAGE_SIZE,

  // Viewer Modal & Live Preview
  viewingItemId: null,
  viewingItemIsTrash: false,
  activeViewerTab: 'html',
  viewerTabLockedByUser: false,
  viewerFullscreen: false,
  viewerHasPreviewImage: false,
  viewerImageUrl: '',
  viewerImageDimensions: '',
  viewerLoadedCode: null,
  isLoadingViewerCode: false,
  viewerArchiveNotes: '',
  isLoadingArchiveNotes: false,
  previewViewport: 'desktop', // 'desktop' | 'tablet' | 'mobile' | 'custom'
  previewCustomWidth: null,
  isResizingPreview: false,
  previewBlobUrl: null,
  currentPreviewId: null,
  previewRenderSeq: 0,

  // Delete, Permanent Purge & Cache Confirmation Modals
  pendingDeleteId: null,
  pendingPermanentAction: null, // { mode: 'single' | 'empty-all' | 'purge-expired', itemId?: string } | null
  pendingCacheAction: null, // 'clear-cache' | 'wipe-all' | null

  // Add / Edit Form State
  formType: 'section',
  lastValidCategory: DEFAULT_CATEGORY,
  rawSelectedImageFile: null, // Raw source File/Blob kept in memory ONLY during active modal session for A/B switching
  selectedImageMode: 'standard', // 'standard' | 'smart' | 'original'
  imageProcessSeq: 0,
  selectedImageFile: null,
  selectedImageAsset: null, // { blob, objectUrl, mime, mimeType, filename, width, height, originalSize, finalSize, compressedSize, modeUsed, statusNote }
  isCompressingImage: false,
  imageCompressionPrefs: null, // Hydrated from ImageCompressionEngine.loadPrefs()
  existingImagePath: '',
  existingImageUrl: '',
  existingImageFilename: '',
  removeExistingImage: false,
  selectedZipFile: null,
  existingZipFilename: '',
  existingZipSize: 0,
  existingZipPath: '',
  isLoadingEditCode: false,

  // Archive Downloads In-Flight
  downloadingItemIds: new Set(),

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

  // Sidebar Compact Workspace Switcher & All-in-One Dropdown
  workspaceSwitcherWrap: document.getElementById('workspaceSwitcherWrap'),
  workspaceSwitcherBtn: document.getElementById('workspaceSwitcherBtn'),
  activeWorkspaceName: document.getElementById('activeWorkspaceName'),
  activeWorkspaceModeBadge: document.getElementById('activeWorkspaceModeBadge'),
  wsMicroStorageTrack: document.getElementById('wsMicroStorageTrack'),
  wsMicroStorageFill: document.getElementById('wsMicroStorageFill'),
  workspaceSwitcherMenu: document.getElementById('workspaceSwitcherMenu'),
  wsDropdownRepo: document.getElementById('wsDropdownRepo'),
  wsDropdownMeta: document.getElementById('wsDropdownMeta'),
  workspaceSwitcherList: document.getElementById('workspaceSwitcherList'),
  openWorkspaceManagerFromMenuBtn: document.getElementById('openWorkspaceManagerFromMenuBtn'),

  navAllItemsBtn: document.getElementById('navAllItemsBtn'),
  navAllItemsLabel: document.getElementById('navAllItemsLabel'),
  navSectionsBtn: document.getElementById('navSectionsBtn'),
  navSectionsLabel: document.getElementById('navSectionsLabel'),
  navPagesBtn: document.getElementById('navPagesBtn'),
  navPagesLabel: document.getElementById('navPagesLabel'),
  navArchivesBtn: document.getElementById('navArchivesBtn'),
  navArchivesLabel: document.getElementById('navArchivesLabel'),
  countAllItems: document.getElementById('countAllItems'),
  countSections: document.getElementById('countSections'),
  countPages: document.getElementById('countPages'),
  countArchives: document.getElementById('countArchives'),

  sidebarTagList: document.getElementById('sidebarTagList'),
  clearTagFilterBtn: document.getElementById('clearTagFilterBtn'),

  // Clean Single-Button Sidebar Footer
  sidebarSettingsBtn: document.getElementById('sidebarSettingsBtn'),

  // Live Repository Storage Meter (Inside Workspace Dropdown)
  repoStorageCard: document.getElementById('repoStorageCard'),
  repoStorageText: document.getElementById('repoStorageText'),
  repoStorageBarTrack: document.getElementById('repoStorageBarTrack'),
  repoStorageBarFill: document.getElementById('repoStorageBarFill'),
  repoStorageHint: document.getElementById('repoStorageHint'),

  topbarWorkspaceRoot: document.getElementById('topbarWorkspaceRoot'),
  topbarContextLabel: document.getElementById('topbarContextLabel'),
  workspaceTitle: document.getElementById('workspaceTitle'),
  librarySummaryText: document.getElementById('librarySummaryText'),
  syncStatusBadge: document.getElementById('syncStatusBadge'),
  refreshBtn: document.getElementById('refreshBtn'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  headerAddItemBtn: document.getElementById('headerAddItemBtn'),
  headerAddItemLabel: document.getElementById('headerAddItemLabel'),

  migrateNowBtn: document.getElementById('migrateNowBtn'),
  migrateNowBtnLabel: document.getElementById('migrateNowBtnLabel'),
  emptyTrashBtn: document.getElementById('emptyTrashBtn'),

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
  setupImportBackupBtn: document.getElementById('setupImportBackupBtn'),

  emptyLibraryState: document.getElementById('emptyLibraryState'),
  emptyStateTitle: document.getElementById('emptyStateTitle'),
  emptyStateDesc: document.getElementById('emptyStateDesc'),
  emptyPrimaryActionBtn: document.getElementById('emptyPrimaryActionBtn'),
  emptyResetFiltersBtn: document.getElementById('emptyResetFiltersBtn'),

  loadingGrid: document.getElementById('loadingGrid'),
  sectionsGrid: document.getElementById('sectionsGrid'),
  paginationFooter: document.getElementById('paginationFooter'),
  paginationCounterText: document.getElementById('paginationCounterText'),
  loadMoreBtn: document.getElementById('loadMoreBtn'),

  // 2-Column Settings & Control Center Modal
  settingsModal: document.getElementById('settingsModal'),
  settingsModalScroll: document.getElementById('settingsModalScroll'),
  settingsNavWorkspaces: document.getElementById('settingsNavWorkspaces'),
  settingsNavRecycleBin: document.getElementById('settingsNavRecycleBin'),
  settingsNavBinBadge: document.getElementById('settingsNavBinBadge'),
  settingsNavStorage: document.getElementById('settingsNavStorage'),
  settingsNavStorageDot: document.getElementById('settingsNavStorageDot'),
  settingsNavPreferences: document.getElementById('settingsNavPreferences'),
  settingsPanelWorkspaces: document.getElementById('settingsPanelWorkspaces'),
  settingsPanelRecycleBin: document.getElementById('settingsPanelRecycleBin'),
  settingsPanelStorage: document.getElementById('settingsPanelStorage'),
  settingsPanelPreferences: document.getElementById('settingsPanelPreferences'),
  settingsWorkspacesSummary: document.getElementById('settingsWorkspacesSummary'),

  // Built-in Recycle Bin Panel inside Settings
  settingsBinSummary: document.getElementById('settingsBinSummary'),
  settingsBinNotices: document.getElementById('settingsBinNotices'),
  settingsBinGraceNotice: document.getElementById('settingsBinGraceNotice'),
  settingsBinGraceTitle: document.getElementById('settingsBinGraceTitle'),
  settingsBinGraceText: document.getElementById('settingsBinGraceText'),
  settingsPurgeExpiredBtn: document.getElementById('settingsPurgeExpiredBtn'),
  settingsBinWarningNotice: document.getElementById('settingsBinWarningNotice'),
  settingsBinWarningText: document.getElementById('settingsBinWarningText'),
  settingsBinInfoNotice: document.getElementById('settingsBinInfoNotice'),
  settingsBinControls: document.getElementById('settingsBinControls'),
  settingsBinSearchInput: document.getElementById('settingsBinSearchInput'),
  settingsBinCategorySelect: document.getElementById('settingsBinCategorySelect'),
  settingsBinLoading: document.getElementById('settingsBinLoading'),
  settingsBinEmpty: document.getElementById('settingsBinEmpty'),
  settingsBinEmptyTitle: document.getElementById('settingsBinEmptyTitle'),
  settingsBinEmptyDesc: document.getElementById('settingsBinEmptyDesc'),
  settingsBinResetFilterBtn: document.getElementById('settingsBinResetFilterBtn'),
  settingsBinGrid: document.getElementById('settingsBinGrid'),

  // Storage & Cache Panel + Legacy Migration Card
  settingsMigrationCard: document.getElementById('settingsMigrationCard'),
  settingsMigrationDesc: document.getElementById('settingsMigrationDesc'),
  settingsRepoStorageRepo: document.getElementById('settingsRepoStorageRepo'),
  refreshRepoSizeBtn: document.getElementById('refreshRepoSizeBtn'),
  settingsRepoStorageText: document.getElementById('settingsRepoStorageText'),
  settingsRepoStorageTrack: document.getElementById('settingsRepoStorageTrack'),
  settingsRepoStorageFill: document.getElementById('settingsRepoStorageFill'),
  settingsRepoStorageHint: document.getElementById('settingsRepoStorageHint'),

  // Preferences Panel
  prefPageSizeGroup: document.getElementById('prefPageSizeGroup'),
  prefThemeDarkBtn: document.getElementById('prefThemeDarkBtn'),
  prefThemeLightBtn: document.getElementById('prefThemeLightBtn'),
  prefImgModeDesc: document.getElementById('prefImgModeDesc'),
  prefImgModeGroup: document.getElementById('prefImgModeGroup'),
  prefImgSmartOptions: document.getElementById('prefImgSmartOptions'),
  prefImgQualityGroup: document.getElementById('prefImgQualityGroup'),
  prefImgMaxWidthGroup: document.getElementById('prefImgMaxWidthGroup'),
  prefImgTallGuardToggle: document.getElementById('prefImgTallGuardToggle'),
  prefImgSmartWebpToggle: document.getElementById('prefImgSmartWebpToggle'),
  prefImgTargetSizeGroup: document.getElementById('prefImgTargetSizeGroup'),
  prefQuickAddBtn: document.getElementById('prefQuickAddBtn'),
  prefQuickAddLabel: document.getElementById('prefQuickAddLabel'),
  prefQuickSyncBtn: document.getElementById('prefQuickSyncBtn'),

  // Emergency-Only Auto-Delete Popup Modal (z-index: 1120)
  emergencyTrashModal: document.getElementById('emergencyTrashModal'),
  emergencyTrashTitle: document.getElementById('emergencyTrashTitle'),
  emergencyTrashDesc: document.getElementById('emergencyTrashDesc'),
  emergencyTrashCountdownLabel: document.getElementById('emergencyTrashCountdownLabel'),
  emergencyTrashCountdown: document.getElementById('emergencyTrashCountdown'),
  emergencyTrashList: document.getElementById('emergencyTrashList'),
  emergencyTrashReviewBtn: document.getElementById('emergencyTrashReviewBtn'),
  emergencyTrashPurgeBtn: document.getElementById('emergencyTrashPurgeBtn'),
  emergencyTrashDismissBtn: document.getElementById('emergencyTrashDismissBtn'),

  wmNewWorkspaceBtn: document.getElementById('wmNewWorkspaceBtn'),
  workspaceManagerList: document.getElementById('workspaceManagerList'),
  exportIncludeTokensCheckbox: document.getElementById('exportIncludeTokensCheckbox'),
  exportWorkspacesBtn: document.getElementById('exportWorkspacesBtn'),
  importWorkspacesBtn: document.getElementById('importWorkspacesBtn'),
  importWorkspacesInput: document.getElementById('importWorkspacesInput'),
  settingsForm: document.getElementById('settingsForm'),
  editingWorkspaceId: document.getElementById('editingWorkspaceId'),
  wmFormTitle: document.getElementById('wmFormTitle'),
  wmFormHint: document.getElementById('wmFormHint'),
  wsName: document.getElementById('wsName'),
  wsMode: document.getElementById('wsMode'),
  ghOwner: document.getElementById('ghOwner'),
  ghRepo: document.getElementById('ghRepo'),
  ghBranch: document.getElementById('ghBranch'),
  reusePatBox: document.getElementById('reusePatBox'),
  reusePatCheckbox: document.getElementById('reusePatCheckbox'),
  reusePatLabel: document.getElementById('reusePatLabel'),
  ghTokenFieldWrap: document.getElementById('ghTokenFieldWrap'),
  ghToken: document.getElementById('ghToken'),
  toggleTokenVisibilityBtn: document.getElementById('toggleTokenVisibilityBtn'),
  testConnectionBtn: document.getElementById('testConnectionBtn'),
  clearSettingsBtn: document.getElementById('clearSettingsBtn'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  connectionTestResult: document.getElementById('connectionTestResult'),
  refreshCacheStatsBtn: document.getElementById('refreshCacheStatsBtn'),
  cacheLocalStorageSize: document.getElementById('cacheLocalStorageSize'),
  cacheIndexedDbSize: document.getElementById('cacheIndexedDbSize'),
  cacheTotalSize: document.getElementById('cacheTotalSize'),
  clearCacheOnlyBtn: document.getElementById('clearCacheOnlyBtn'),
  wipeAllDataBtn: document.getElementById('wipeAllDataBtn'),

  // Add / Edit Item Modal
  sectionFormModal: document.getElementById('sectionFormModal'),
  sectionFormModalTitle: document.getElementById('sectionFormModalTitle'),
  sectionFormModalSubtitle: document.getElementById('sectionFormModalSubtitle'),
  sectionForm: document.getElementById('sectionForm'),
  editingSectionId: document.getElementById('editingSectionId'),
  itemTypeToggleField: document.getElementById('itemTypeToggleField'),
  itemTypeSegmentedControl: document.getElementById('itemTypeSegmentedControl'),
  lockedTypeBadgeWrap: document.getElementById('lockedTypeBadgeWrap'),
  lockedTypeBadge: document.getElementById('lockedTypeBadge'),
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
  tagCombobox: document.getElementById('tagCombobox'),
  tagComboboxControl: document.getElementById('tagComboboxControl'),
  tagChipsList: document.getElementById('tagChipsList'),
  tagComboboxMenu: document.getElementById('tagComboboxMenu'),

  // Archive Form Inputs
  archiveMetaFields: document.getElementById('archiveMetaFields'),
  archiveVersion: document.getElementById('archiveVersion'),
  archiveDemoUrl: document.getElementById('archiveDemoUrl'),
  zipUploadSection: document.getElementById('zipUploadSection'),
  archiveZipRequiredMark: document.getElementById('archiveZipRequiredMark'),
  zipDropzone: document.getElementById('zipDropzone'),
  archiveZipInput: document.getElementById('archiveZipInput'),
  zipDropzoneLabel: document.getElementById('zipDropzoneLabel'),
  zipSelectedBox: document.getElementById('zipSelectedBox'),
  zipSelectedName: document.getElementById('zipSelectedName'),
  zipSelectedSize: document.getElementById('zipSelectedSize'),
  clearZipBtn: document.getElementById('clearZipBtn'),

  sectionImageInput: document.getElementById('sectionImageInput'),
  imageDropzone: document.getElementById('imageDropzone'),
  uploadDropzoneLabel: document.getElementById('uploadDropzoneLabel'),
  imagePreviewBox: document.getElementById('imagePreviewBox'),
  imagePreviewImg: document.getElementById('imagePreviewImg'),
  imagePreviewName: document.getElementById('imagePreviewName'),
  imagePreviewSub: document.getElementById('imagePreviewSub'),
  imagePreviewModeRow: document.getElementById('imagePreviewModeRow'),
  imagePreviewModeGroup: document.getElementById('imagePreviewModeGroup'),
  imagePreviewProcessing: document.getElementById('imagePreviewProcessing'),
  removeImageBtn: document.getElementById('removeImageBtn'),
  editCodeLoadingNotice: document.getElementById('editCodeLoadingNotice'),
  editCodeLoadingText: document.getElementById('editCodeLoadingText'),
  codeEditorsGrid: document.getElementById('codeEditorsGrid'),
  codeFieldHtml: document.getElementById('codeFieldHtml'),
  codeFieldCss: document.getElementById('codeFieldCss'),
  codeFieldJs: document.getElementById('codeFieldJs'),
  codeFieldOther: document.getElementById('codeFieldOther'),
  sectionOtherLabel: document.getElementById('sectionOtherLabel'),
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
  viewerTrashBadge: document.getElementById('viewerTrashBadge'),
  viewerMeta: document.getElementById('viewerMeta'),
  viewerHeaderPathRow: document.getElementById('viewerHeaderPathRow'),
  viewerHeaderFolderPath: document.getElementById('viewerHeaderFolderPath'),
  viewerHeaderCopyPathBtn: document.getElementById('viewerHeaderCopyPathBtn'),
  viewerEditBtn: document.getElementById('viewerEditBtn'),
  viewerDeleteBtn: document.getElementById('viewerDeleteBtn'),
  viewerRestoreBtn: document.getElementById('viewerRestoreBtn'),
  viewerPermDeleteBtn: document.getElementById('viewerPermDeleteBtn'),
  viewerFullscreenBtn: document.getElementById('viewerFullscreenBtn'),
  viewerWorkspace: document.getElementById('viewerWorkspace'),
  viewerLeftCol: document.getElementById('viewerLeftCol'),
  viewerRightCol: document.getElementById('viewerRightCol'),
  viewerCodeRightWrap: document.getElementById('viewerCodeRightWrap'),
  viewerArchivePanel: document.getElementById('viewerArchivePanel'),
  archiveDetailFilename: document.getElementById('archiveDetailFilename'),
  archiveDetailVersionBadge: document.getElementById('archiveDetailVersionBadge'),
  archiveDetailSize: document.getElementById('archiveDetailSize'),
  archiveDetailDemoBtn: document.getElementById('archiveDetailDemoBtn'),
  archiveDetailDownloadBtn: document.getElementById('archiveDetailDownloadBtn'),
  archiveDetailDownloadLabel: document.getElementById('archiveDetailDownloadLabel'),
  copyArchiveNotesBtn: document.getElementById('copyArchiveNotesBtn'),
  copyArchiveNotesLabel: document.getElementById('copyArchiveNotesLabel'),
  archiveNotesLoading: document.getElementById('archiveNotesLoading'),
  archiveNotesSurface: document.getElementById('archiveNotesSurface'),
  archiveNotesEmpty: document.getElementById('archiveNotesEmpty'),
  archiveNotesContent: document.getElementById('archiveNotesContent'),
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

  // Soft Delete Confirmation Modal
  deleteModal: document.getElementById('deleteModal'),
  deleteSectionName: document.getElementById('deleteSectionName'),
  deleteFolderPath: document.getElementById('deleteFolderPath'),
  confirmDeleteBtn: document.getElementById('confirmDeleteBtn'),

  // Permanent Delete / Empty Recycle Bin Modal
  permanentDeleteModal: document.getElementById('permanentDeleteModal'),
  permanentDeleteTitle: document.getElementById('permanentDeleteTitle'),
  permanentDeleteMessage: document.getElementById('permanentDeleteMessage'),
  permanentDeleteSub: document.getElementById('permanentDeleteSub'),
  confirmPermanentDeleteBtn: document.getElementById('confirmPermanentDeleteBtn'),
  confirmPermanentDeleteLabel: document.getElementById('confirmPermanentDeleteLabel'),

  // Browser Cache & Wipe Confirmation Modal
  cacheConfirmModal: document.getElementById('cacheConfirmModal'),
  cacheConfirmTitle: document.getElementById('cacheConfirmTitle'),
  cacheConfirmMessage: document.getElementById('cacheConfirmMessage'),
  confirmCacheActionBtn: document.getElementById('confirmCacheActionBtn'),
  confirmCacheActionLabel: document.getElementById('confirmCacheActionLabel'),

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

function normalizeWorkspaceMode(mode) {
  return WORKSPACE_MODES[mode] ? mode : 'code-both';
}

function sanitizeWorkspace(raw = {}) {
  const repoCfg = sanitizeRepoConfig(raw);
  const mode = normalizeWorkspaceMode(raw.mode);
  const fallbackName = repoCfg.repo || 'My Workspace';
  const name = String(raw.name || '').trim() || fallbackName;
  const id = String(raw.id || '').trim() || `ws_${generateId()}`;

  return {
    id,
    name,
    mode,
    owner: repoCfg.owner,
    repo: repoCfg.repo,
    branch: repoCfg.branch || 'main',
    token: repoCfg.token,
  };
}

function loadLegacyConfig() {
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

function saveWorkspacesToStorage() {
  try {
    localStorage.setItem(WORKSPACES_STORAGE_KEY, JSON.stringify(state.workspaces));
    if (state.activeWorkspaceId) {
      localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, state.activeWorkspaceId);
    } else {
      localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
    }
    const active = getActiveWorkspace();
    if (active && hasRepoConfig(active)) {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          owner: active.owner,
          repo: active.repo,
          branch: active.branch,
          token: active.token,
        })
      );
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function getActiveWorkspace() {
  if (!state.activeWorkspaceId) return null;
  return state.workspaces.find((ws) => ws.id === state.activeWorkspaceId) || null;
}

function getActiveWorkspaceMode() {
  const active = getActiveWorkspace();
  return normalizeWorkspaceMode(active?.mode);
}

function getActiveWorkspaceModeConfig() {
  return WORKSPACE_MODES[getActiveWorkspaceMode()] || WORKSPACE_MODES['code-both'];
}

function getAllowedTypesForWorkspace() {
  return getActiveWorkspaceModeConfig().allowedTypes;
}

function getDefaultViewForWorkspace() {
  return getActiveWorkspaceModeConfig().defaultView;
}

function ensureValidActiveViewForWorkspace() {
  if (state.activeView === 'trash') {
    return;
  }
  const mode = getActiveWorkspaceMode();
  if (mode === 'code-sections') {
    state.activeView = 'section';
  } else if (mode === 'code-pages') {
    state.activeView = 'page';
  } else if (mode === 'zip-vault') {
    state.activeView = 'archive';
  } else {
    if (!['all', 'section', 'page'].includes(state.activeView)) {
      state.activeView = 'all';
    }
  }
}

function syncActiveConfigFromWorkspace() {
  const active = getActiveWorkspace();
  if (active) {
    state.config = {
      owner: active.owner,
      repo: active.repo,
      branch: active.branch || 'main',
      token: active.token || '',
    };
  } else {
    state.config = { owner: '', repo: '', branch: 'main', token: '' };
  }
  ensureValidActiveViewForWorkspace();
}

/**
 * Automatic backward-compatible migration:
 * If legacy `shelfcode_github_config` exists and `shelfcode_workspaces` does not,
 * migrate it automatically as the first workspace (`mode: "code-both"`) so zero settings or caches are lost.
 */
function initWorkspaces() {
  let workspaces = [];
  let loadedFromNewKey = false;

  try {
    const rawList = localStorage.getItem(WORKSPACES_STORAGE_KEY);
    if (rawList !== null) {
      loadedFromNewKey = true;
      const parsed = JSON.parse(rawList);
      if (Array.isArray(parsed)) {
        workspaces = parsed
          .map(sanitizeWorkspace)
          .filter((ws) => Boolean(ws.owner && ws.repo));
      }
    }
  } catch {
    workspaces = [];
  }

  if (!loadedFromNewKey) {
    const legacy = loadLegacyConfig();
    if (legacy.owner && legacy.repo) {
      const migrated = sanitizeWorkspace({
        id: `ws_${generateId()}`,
        name: legacy.repo || 'Main Code Library',
        mode: 'code-both',
        owner: legacy.owner,
        repo: legacy.repo,
        branch: legacy.branch || 'main',
        token: legacy.token || '',
      });
      workspaces = [migrated];
      state.workspaces = workspaces;
      state.activeWorkspaceId = migrated.id;
      saveWorkspacesToStorage();
      syncActiveConfigFromWorkspace();
      return;
    }
  }

  state.workspaces = workspaces;

  let savedActiveId = null;
  try {
    savedActiveId = localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY);
  } catch {
    savedActiveId = null;
  }

  if (savedActiveId && workspaces.some((ws) => ws.id === savedActiveId)) {
    state.activeWorkspaceId = savedActiveId;
  } else if (workspaces.length > 0) {
    state.activeWorkspaceId = workspaces[0].id;
  } else {
    state.activeWorkspaceId = null;
  }

  syncActiveConfigFromWorkspace();
}

function findSavedTokenForOwner(owner, excludeWorkspaceId = null) {
  const target = String(owner || '').trim().toLowerCase();
  if (!target) return null;
  const match = state.workspaces.find(
    (ws) =>
      ws.id !== excludeWorkspaceId &&
      ws.owner.toLowerCase() === target &&
      Boolean(ws.token && ws.token.trim())
  );
  return match || null;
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

function getRepoSizeCacheKey(cfg = state.config) {
  return `${getCacheNamespace(cfg)}::repo_size_kb`;
}

function readCachedRepoSize(cfg = state.config) {
  if (!hasRepoConfig(cfg)) return null;
  try {
    const raw = localStorage.getItem(getRepoSizeCacheKey(cfg));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Number.isFinite(Number(parsed.sizeKB))) {
      return Math.max(0, Number(parsed.sizeKB));
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedRepoSize(sizeKB, cfg = state.config) {
  if (!hasRepoConfig(cfg) || !Number.isFinite(Number(sizeKB))) return;
  try {
    localStorage.setItem(
      getRepoSizeCacheKey(cfg),
      JSON.stringify({
        sizeKB: Math.max(0, Number(sizeKB)),
        cachedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function formatRepoSizeFromKB(sizeKB) {
  const kb = Math.max(0, Number(sizeKB) || 0);
  if (kb < 1024) {
    return `${Math.round(kb)} KB`;
  }
  const mb = kb / 1024;
  if (mb < 1024) {
    return `${mb >= 100 ? mb.toFixed(0) : mb.toFixed(1)} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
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

function getTrashCacheKey(cfg = state.config) {
  return `${getCacheNamespace(cfg)}::index::trash`;
}

function getBinGraceStorageKey(cfg = state.config) {
  return `${BIN_GRACE_STORAGE_PREFIX}${cfg.owner.toLowerCase()}/${cfg.repo.toLowerCase()}/${cfg.branch}`;
}

function readBinGraceMap(cfg = state.config) {
  if (!hasRepoConfig(cfg)) return {};
  try {
    const raw = localStorage.getItem(getBinGraceStorageKey(cfg));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean = {};
    Object.entries(parsed).forEach(([id, ts]) => {
      const num = Number(ts);
      if (id && Number.isFinite(num) && num > 0) {
        clean[id] = num;
      }
    });
    return clean;
  } catch {
    return {};
  }
}

function writeBinGraceMap(map, cfg = state.config) {
  if (!hasRepoConfig(cfg)) return;
  const key = getBinGraceStorageKey(cfg);
  try {
    const entries = Object.entries(map || {}).filter(([, ts]) => Number.isFinite(Number(ts)) && Number(ts) > 0);
    if (entries.length === 0) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage errors
  }
}

function clearBinGraceForItems(itemIds, cfg = state.config) {
  if (!hasRepoConfig(cfg) || !Array.isArray(itemIds) || itemIds.length === 0) return;
  const map = readBinGraceMap(cfg);
  let changed = false;
  itemIds.forEach((id) => {
    if (Object.prototype.hasOwnProperty.call(map, id)) {
      delete map[id];
      changed = true;
    }
  });
  if (changed) {
    writeBinGraceMap(map, cfg);
  }
}

function clearBinGraceForRepo(cfg = state.config) {
  if (!hasRepoConfig(cfg)) return;
  try {
    localStorage.removeItem(getBinGraceStorageKey(cfg));
  } catch {
    // Ignore storage errors
  }
}

function clearAllBinGraceStorage() {
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(BIN_GRACE_STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}

function readCachedTrashIndex(cfg = state.config) {
  if (!hasRepoConfig(cfg)) return null;
  try {
    const raw = localStorage.getItem(getTrashCacheKey(cfg));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return null;
    return {
      items: parsed.items.map(normalizeTrashItem),
      manifestUpdatedAt: parsed.manifestUpdatedAt || null,
      cachedAt: parsed.cachedAt || null,
    };
  } catch {
    return null;
  }
}

function writeCachedTrashIndex(items, manifestUpdatedAt, cfg = state.config) {
  if (!hasRepoConfig(cfg)) return;
  try {
    localStorage.setItem(
      getTrashCacheKey(cfg),
      JSON.stringify({
        items: items.map(serializeTrashItem),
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
    localStorage.removeItem(getRepoSizeCacheKey(cfg));
    localStorage.removeItem(getTrashCacheKey(cfg));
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
  stopBinGraceCountdownTimer();
  state.manifest = createEmptyManifest();
  state.manifestSha = null;
  state.isLegacyManifest = false;
  state.itemsByType = createEmptyTypeMap(() => []);
  state.indexShas = createEmptyTypeMap(() => null);
  state.indexSyncedTimestamps = createEmptyTypeMap(() => null);
  state.loadedTypes.clear();
  state.loadingTypes.clear();
  state.trashItems = [];
  state.trashSha = null;
  state.trashSyncedTimestamp = null;
  state.trashLoaded = false;
  state.trashLoading = false;
  state.binWarningDismissed = false;
  state.settingsBinSearch = '';
  state.settingsBinCategory = 'all';
  state.isAutoPurgingBin = false;
  state.binAutoPurgeBackoffUntil = 0;
  state.syncStatus = 'idle';
  state.repoSizeKB = null;
  clearSessionCaches();
  closeEmergencyTrashModal();
}

function hasRepoConfig(cfg = state.config) {
  return Boolean(cfg && cfg.owner && cfg.repo);
}

function hasWriteConfig(cfg = state.config) {
  return Boolean(cfg && cfg.owner && cfg.repo && cfg.token);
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
        reject(new Error('Could not read file data.'));
        return;
      }
      resolve({
        dataUrl: result,
        base64: result.slice(commaIndex + 1),
      });
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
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

function sanitizeZipFilename(rawName, fallbackTitle = 'archive') {
  const base = String(rawName || '')
    .trim()
    .replace(/\.zip$/i, '');
  const clean = slugify(base || fallbackTitle, 'archive');
  return `${clean}.zip`;
}

/**
 * Centralized Security & Sanitization Utilities:
 * - escapeHtml(): strict HTML entity escaping for any dynamic string
 * - redactSensitiveTokens(): strips accidental PAT or Bearer credentials from error/status text
 * - sanitizeExternalUrl() / isSafeExternalUrl(): strictly permits only http:// and https:// URLs
 */
const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
}

function redactSensitiveTokens(text) {
  return String(text ?? '')
    .replace(/github_pat_[A-Za-z0-9_]+/g, '[redacted-token]')
    .replace(/\bgh[pousr]_[A-Za-z0-9_]+/g, '[redacted-token]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]');
}

function sanitizeExternalUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  // Explicitly reject control characters or non-HTTP(S) schemes (javascript:, data:, vbscript:, etc.)
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.href;
  } catch {
    return '';
  }
}

function isSafeExternalUrl(rawUrl) {
  return Boolean(sanitizeExternalUrl(rawUrl));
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

/* ============================================================================
   Modular Image Compression Engine (Standard / Smart Custom / Original)
   - Leaves compressImageToWebP() 100% untouched as the default Standard mode.
   - Clean, reusable API ready for future workspace modes (e.g., Image Gallery).
   ============================================================================ */

const ImageCompressionEngine = (() => {
  const STORAGE_KEY = IMAGE_COMPRESSION_PREFS_STORAGE_KEY;
  const QUALITY_PRESETS = Object.freeze({
    high: 0.9,
    balanced: 0.82,
    eco: 0.68,
  });
  const VALID_MODES = new Set(['standard', 'smart', 'original']);
  const VALID_MAX_WIDTHS = new Set([1400, 1920, 0]);
  const VALID_TARGET_SIZES = new Set([0, 300, 500]);
  const SMART_TALL_MAX_HEIGHT = 6000;
  const SMART_TALL_MIN_WIDTH = 1000;
  const SMART_CANVAS_HARD_MAX_HEIGHT = 12000;
  const SMART_WEBP_SKIP_MAX_BYTES = 250 * 1024;
  const TARGET_QUALITY_STEP = 0.06;
  const TARGET_QUALITY_FLOOR = 0.5;

  const DEFAULTS = Object.freeze({
    mode: 'standard',
    qualityPreset: 'balanced',
    maxWidth: 1400,
    tallScreenshotGuard: true,
    smartWebpRecompress: true,
    targetSizeKB: 0,
  });

  function normalizePrefs(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const mode = VALID_MODES.has(src.mode) ? src.mode : DEFAULTS.mode;
    const qualityPreset = Object.prototype.hasOwnProperty.call(QUALITY_PRESETS, src.qualityPreset)
      ? src.qualityPreset
      : DEFAULTS.qualityPreset;
    const parsedMaxWidth = Number(src.maxWidth);
    const maxWidth = VALID_MAX_WIDTHS.has(parsedMaxWidth) ? parsedMaxWidth : DEFAULTS.maxWidth;
    const tallScreenshotGuard =
      typeof src.tallScreenshotGuard === 'boolean'
        ? src.tallScreenshotGuard
        : DEFAULTS.tallScreenshotGuard;
    const smartWebpRecompress =
      typeof src.smartWebpRecompress === 'boolean'
        ? src.smartWebpRecompress
        : DEFAULTS.smartWebpRecompress;
    const parsedTarget = Number(src.targetSizeKB);
    const targetSizeKB = VALID_TARGET_SIZES.has(parsedTarget)
      ? parsedTarget
      : DEFAULTS.targetSizeKB;

    return {
      mode,
      qualityPreset,
      maxWidth,
      tallScreenshotGuard,
      smartWebpRecompress,
      targetSizeKB,
    };
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      return normalizePrefs(JSON.parse(raw));
    } catch {
      return { ...DEFAULTS };
    }
  }

  function savePrefs(nextPrefs) {
    const normalized = normalizePrefs(nextPrefs);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors gracefully
    }
    return normalized;
  }

  function sanitizeImageExtension(file) {
    const allowed = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg']);
    const nameMatch = String(file?.name || '').match(/\.([a-zA-Z0-9]+)$/);
    if (nameMatch) {
      const candidate = nameMatch[1].toLowerCase();
      if (allowed.has(candidate)) {
        return candidate === 'jpeg' ? 'jpg' : candidate;
      }
    }
    const mimeMap = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'image/svg+xml': 'svg',
    };
    const mime = String(file?.type || '').toLowerCase();
    return mimeMap[mime] || 'png';
  }

  function getMimeForExt(ext, fallbackMime = 'image/png') {
    const map = {
      png: 'image/png',
      jpg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      svg: 'image/svg+xml',
    };
    return map[ext] || fallbackMime || 'image/png';
  }

  /**
   * Pure JS animated WebP detector: inspects RIFF/WEBP binary header for
   * VP8X animation bit (0x02) or ANIM / ANMF chunks within the first 4 KB.
   */
  async function isAnimatedWebP(blob) {
    try {
      if (!blob || typeof blob.slice !== 'function') return false;
      const buf = await blob.slice(0, 4096).arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes.length < 16) return false;

      const fourCC = (off) =>
        String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);

      if (fourCC(0) !== 'RIFF' || fourCC(8) !== 'WEBP') return false;

      let offset = 12;
      while (offset + 8 <= bytes.length) {
        const chunkType = fourCC(offset);
        const chunkSize =
          bytes[offset + 4] |
          (bytes[offset + 5] << 8) |
          (bytes[offset + 6] << 16) |
          ((bytes[offset + 7] << 24) >>> 0);

        if (chunkType === 'ANIM' || chunkType === 'ANMF') {
          return true;
        }

        if (chunkType === 'VP8X' && offset + 9 <= bytes.length) {
          const flags = bytes[offset + 8];
          if ((flags & 0x02) !== 0) {
            return true;
          }
        }

        const paddedSize = chunkSize + (chunkSize & 1);
        const nextOffset = offset + 8 + paddedSize;
        if (nextOffset <= offset || nextOffset > bytes.length) break;
        offset = nextOffset;
      }

      // Secondary safety scan for ANIM FourCC in header buffer
      for (let i = 12; i + 4 <= bytes.length; i += 1) {
        if (
          bytes[i] === 0x41 &&
          bytes[i + 1] === 0x4e &&
          bytes[i + 2] === 0x49 &&
          bytes[i + 3] === 0x4d
        ) {
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  function computeSmartTargetDimensions(naturalWidth, naturalHeight, prefs) {
    let targetWidth = naturalWidth;
    let targetHeight = naturalHeight;

    if (prefs.maxWidth > 0 && targetWidth > prefs.maxWidth) {
      const scale = prefs.maxWidth / targetWidth;
      targetWidth *= scale;
      targetHeight *= scale;
    }

    const heightCap = prefs.tallScreenshotGuard ? SMART_TALL_MAX_HEIGHT : WEBP_MAX_HEIGHT;

    if (targetHeight > heightCap) {
      const scaledWidth = targetWidth * (heightCap / targetHeight);

      if (
        prefs.tallScreenshotGuard &&
        naturalWidth >= SMART_TALL_MIN_WIDTH &&
        scaledWidth < SMART_TALL_MIN_WIDTH
      ) {
        // Preserve readable width (>= 1000px) for tall full-page screenshots unless exceeding canvas hard limit
        const preservedWidth = Math.min(targetWidth, Math.max(SMART_TALL_MIN_WIDTH, scaledWidth));
        const widthScale = preservedWidth / targetWidth;
        targetWidth = preservedWidth;
        targetHeight *= widthScale;

        if (targetHeight > SMART_CANVAS_HARD_MAX_HEIGHT) {
          const hardScale = SMART_CANVAS_HARD_MAX_HEIGHT / targetHeight;
          targetWidth *= hardScale;
          targetHeight *= hardScale;
        }
      } else {
        const scale = heightCap / targetHeight;
        targetWidth *= scale;
        targetHeight *= scale;
      }
    }

    targetWidth = Math.max(1, Math.round(targetWidth));
    targetHeight = Math.max(1, Math.round(targetHeight));

    return {
      width: targetWidth,
      height: targetHeight,
      needsDownscale: targetWidth < naturalWidth || targetHeight < naturalHeight,
    };
  }

  async function readDimensionsSafely(blob) {
    try {
      const img = await loadImageElementFromBlob(blob);
      return {
        img,
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0,
      };
    } catch {
      return { img: null, width: 0, height: 0 };
    }
  }

  function formatPercentSaved(originalSize, finalSize) {
    if (!originalSize || originalSize <= 0 || finalSize >= originalSize) return 0;
    return Math.round(((originalSize - finalSize) / originalSize) * 100);
  }

  /**
   * Unified entry point for Standard, Smart Custom, and Original image processing.
   * @returns {Promise<{ blob, filename, mimeType, width, height, originalSize, finalSize, modeUsed, statusNote }>}
   */
  async function processImage(rawFile, overrideMode = null, savedPrefs = null) {
    const prefs = normalizePrefs(savedPrefs || loadPrefs());
    const modeUsed = VALID_MODES.has(overrideMode) ? overrideMode : prefs.mode;
    const safeExt = sanitizeImageExtension(rawFile);
    const originalFilename = `preview.${safeExt}`;
    const originalMime = getMimeForExt(safeExt, rawFile?.type);
    const originalSize = Number(rawFile?.size || 0);

    // -------------------------------------------------------------------------
    // MODE 1: STANDARD (Calls existing untouched compressImageToWebP directly)
    // -------------------------------------------------------------------------
    if (modeUsed === 'standard') {
      const std = await compressImageToWebP(rawFile);
      const pct = formatPercentSaved(std.originalSize, std.compressedSize);
      let statusNote = 'Kept original format';
      if (std.mime === 'image/svg+xml' || std.filename === 'preview.svg') {
        statusNote = 'SVG preserved';
      } else if (std.wasCompressed) {
        statusNote =
          pct > 0
            ? `Saved ${pct}% (was ${formatFileSize(std.originalSize)})`
            : 'Standard WebP';
      }

      return {
        blob: std.blob,
        filename: std.filename,
        mimeType: std.mime || originalMime,
        width: std.width || 0,
        height: std.height || 0,
        originalSize: std.originalSize,
        finalSize: std.compressedSize,
        modeUsed: 'standard',
        statusNote,
      };
    }

    // -------------------------------------------------------------------------
    // MODE 2: ORIGINAL (No canvas re-encoding; keeps exact untouched source file)
    // -------------------------------------------------------------------------
    if (modeUsed === 'original') {
      const dims = await readDimensionsSafely(rawFile);
      return {
        blob: rawFile,
        filename: originalFilename,
        mimeType: originalMime,
        width: dims.width,
        height: dims.height,
        originalSize,
        finalSize: originalSize,
        modeUsed: 'original',
        statusNote: 'Original untouched',
      };
    }

    // -------------------------------------------------------------------------
    // MODE 3: SMART CUSTOM (Non-destructive smart WebP optimization pipeline)
    // -------------------------------------------------------------------------
    if (safeExt === 'svg' || originalMime === 'image/svg+xml') {
      return {
        blob: rawFile,
        filename: 'preview.svg',
        mimeType: 'image/svg+xml',
        width: 0,
        height: 0,
        originalSize,
        finalSize: originalSize,
        modeUsed: 'smart',
        statusNote: 'SVG preserved',
      };
    }

    if (safeExt === 'gif' || originalMime === 'image/gif') {
      const dims = await readDimensionsSafely(rawFile);
      return {
        blob: rawFile,
        filename: 'preview.gif',
        mimeType: 'image/gif',
        width: dims.width,
        height: dims.height,
        originalSize,
        finalSize: originalSize,
        modeUsed: 'smart',
        statusNote: 'GIF preserved',
      };
    }

    const isWebpSource = safeExt === 'webp' || originalMime === 'image/webp';
    if (isWebpSource) {
      const animated = await isAnimatedWebP(rawFile);
      if (animated) {
        const dims = await readDimensionsSafely(rawFile);
        return {
          blob: rawFile,
          filename: 'preview.webp',
          mimeType: 'image/webp',
          width: dims.width,
          height: dims.height,
          originalSize,
          finalSize: originalSize,
          modeUsed: 'smart',
          statusNote: 'Animated WebP preserved',
        };
      }
    }

    const { img, width: naturalWidth, height: naturalHeight } = await readDimensionsSafely(rawFile);
    if (!img || !naturalWidth || !naturalHeight) {
      return {
        blob: rawFile,
        filename: originalFilename,
        mimeType: originalMime,
        width: 0,
        height: 0,
        originalSize,
        finalSize: originalSize,
        modeUsed: 'smart',
        statusNote: 'Original preserved',
      };
    }

    // Static WebP handling
    const maxWidthLimit = prefs.maxWidth > 0 ? prefs.maxWidth : Infinity;
    const heightCap = prefs.tallScreenshotGuard ? SMART_TALL_MAX_HEIGHT : WEBP_MAX_HEIGHT;
    if (isWebpSource) {
      if (!prefs.smartWebpRecompress) {
        return {
          blob: rawFile,
          filename: 'preview.webp',
          mimeType: 'image/webp',
          width: naturalWidth,
          height: naturalHeight,
          originalSize,
          finalSize: originalSize,
          modeUsed: 'smart',
          statusNote: 'Kept original WebP (re-compress off)',
        };
      }
      if (
        originalSize <= SMART_WEBP_SKIP_MAX_BYTES &&
        naturalWidth <= maxWidthLimit &&
        naturalHeight <= heightCap
      ) {
        return {
          blob: rawFile,
          filename: 'preview.webp',
          mimeType: 'image/webp',
          width: naturalWidth,
          height: naturalHeight,
          originalSize,
          finalSize: originalSize,
          modeUsed: 'smart',
          statusNote: 'Kept original WebP (already optimal)',
        };
      }
    }

    const target = computeSmartTargetDimensions(naturalWidth, naturalHeight, prefs);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        blob: rawFile,
        filename: originalFilename,
        mimeType: originalMime,
        width: naturalWidth,
        height: naturalHeight,
        originalSize,
        finalSize: originalSize,
        modeUsed: 'smart',
        statusNote: 'Original preserved',
      };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, target.width, target.height);

    const startQuality = QUALITY_PRESETS[prefs.qualityPreset] || QUALITY_PRESETS.balanced;
    let bestBlob = await canvasToBlob(canvas, 'image/webp', startQuality);

    // Optional Target Size Guard: gently step quality down to floor 0.50 if exceeding target
    const targetBytes = prefs.targetSizeKB > 0 ? prefs.targetSizeKB * 1024 : 0;
    let steppedForTarget = false;
    if (
      targetBytes > 0 &&
      bestBlob &&
      bestBlob.type === 'image/webp' &&
      bestBlob.size > targetBytes
    ) {
      let currentQ = startQuality;
      while (currentQ > TARGET_QUALITY_FLOOR + 0.001 && bestBlob.size > targetBytes) {
        currentQ = Math.max(
          TARGET_QUALITY_FLOOR,
          Math.round((currentQ - TARGET_QUALITY_STEP) * 100) / 100
        );
        const candidateBlob = await canvasToBlob(canvas, 'image/webp', currentQ);
        if (candidateBlob && candidateBlob.type === 'image/webp' && candidateBlob.size > 0) {
          if (candidateBlob.size < bestBlob.size) {
            bestBlob = candidateBlob;
            steppedForTarget = true;
          }
        }
        if (currentQ <= TARGET_QUALITY_FLOOR) break;
      }
    }

    // Fallback if browser could not encode WebP
    if (!bestBlob || bestBlob.type !== 'image/webp' || bestBlob.size === 0) {
      return {
        blob: rawFile,
        filename: originalFilename,
        mimeType: originalMime,
        width: naturalWidth,
        height: naturalHeight,
        originalSize,
        finalSize: originalSize,
        modeUsed: 'smart',
        statusNote: 'Kept original format',
      };
    }

    // "Smaller Wins" Safety Rule (ALWAYS active in Smart mode):
    // If output isn't smaller than original AND dimensions didn't need downscaling, keep original untouched.
    if (bestBlob.size >= originalSize && !target.needsDownscale) {
      return {
        blob: rawFile,
        filename: originalFilename,
        mimeType: originalMime,
        width: naturalWidth,
        height: naturalHeight,
        originalSize,
        finalSize: originalSize,
        modeUsed: 'smart',
        statusNote: isWebpSource
          ? 'Kept original WebP (already optimal)'
          : 'Kept original (already smaller)',
      };
    }

    const pct = formatPercentSaved(originalSize, bestBlob.size);
    let statusNote;
    if (pct > 0) {
      statusNote = `Smart WebP · Saved ${pct}% (was ${formatFileSize(originalSize)})`;
      if (steppedForTarget && targetBytes > 0 && bestBlob.size <= targetBytes) {
        statusNote += ` · ≤${prefs.targetSizeKB} KB`;
      }
    } else {
      statusNote = `Smart WebP · Resized to ${target.width}×${target.height}px`;
    }

    return {
      blob: bestBlob,
      filename: 'preview.webp',
      mimeType: 'image/webp',
      width: target.width,
      height: target.height,
      originalSize,
      finalSize: bestBlob.size,
      modeUsed: 'smart',
      statusNote,
    };
  }

  return {
    STORAGE_KEY,
    DEFAULTS,
    QUALITY_PRESETS,
    loadPrefs,
    savePrefs,
    normalizePrefs,
    sanitizeImageExtension,
    isAnimatedWebP,
    computeSmartTargetDimensions,
    processImage,
  };
})();

state.imageCompressionPrefs = ImageCompressionEngine.loadPrefs();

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
 * Trims whitespace, strips stray leading/trailing punctuation (e.g. periods, commas,
 * semicolons, colons, slashes, hashes), collapses internal multiple spaces into one,
 * and prevents empty strings. Preserves clean casing so workspace case-matching works naturally.
 */
function sanitizeSingleTag(rawTag) {
  return String(rawTag || '')
    .trim()
    .replace(/^[\s.,;:!?#@'"`~_\-()/\\[\]{}|]+|[\s.,;:!?#@'"`~_\-()/\\[\]{}|]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTagsInput(raw) {
  const parts = Array.isArray(raw) ? raw : String(raw || '').split(',');
  const seenLower = new Set();
  const result = [];
  parts.forEach((part) => {
    const cleaned = sanitizeSingleTag(part);
    if (!cleaned) return;
    const lower = cleaned.toLowerCase();
    if (!seenLower.has(lower)) {
      seenLower.add(lower);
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
  const allowed = getAllowedTypesForWorkspace();
  const merged = [];
  allowed.forEach((type) => {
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

function findTrashItemById(itemId) {
  if (!itemId) return null;
  return state.trashItems.find((it) => it.id === itemId) || null;
}

function findItemAnywhereById(itemId) {
  return findLoadedItemById(itemId) || findTrashItemById(itemId);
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

  const rawTrashIdx = raw?.indexes?.trash;
  base.indexes.trash = {
    path:
      typeof rawTrashIdx?.path === 'string' && rawTrashIdx.path
        ? rawTrashIdx.path
        : TRASH_INDEX_PATH,
    count: Number.isFinite(Number(rawTrashIdx?.count)) ? Math.max(0, Number(rawTrashIdx.count)) : 0,
    updatedAt:
      typeof rawTrashIdx?.updatedAt === 'string' && rawTrashIdx.updatedAt
        ? rawTrashIdx.updatedAt
        : base.updatedAt,
  };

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

  if (type === 'archive') {
    const notesFile =
      typeof rawFiles.notes === 'string' && rawFiles.notes
        ? rawFiles.notes
        : typeof rawFiles.other === 'string' && rawFiles.other
          ? rawFiles.other
          : null;
    const zipSize = Number.isFinite(Number(rawFiles.zipSize))
      ? Math.max(0, Number(rawFiles.zipSize))
      : 0;

    return {
      id: String(raw.id || generateId()),
      type: 'archive',
      title: String(raw.title || 'Untitled Archive'),
      category,
      version: typeof raw.version === 'string' ? raw.version.trim() : '',
      demoUrl: typeof raw.demoUrl === 'string' ? raw.demoUrl.trim() : '',
      tags,
      folderPath,
      files: {
        zip: typeof rawFiles.zip === 'string' && rawFiles.zip ? rawFiles.zip : null,
        zipSize,
        image: typeof rawFiles.image === 'string' && rawFiles.image ? rawFiles.image : null,
        notes: notesFile,
        other: notesFile,
        html: null,
        css: null,
        js: null,
      },
      createdAt,
      updatedAt,
      isLegacy: false,
      legacyCode: null,
      legacyImageUrl: '',
      legacyImagePath: '',
    };
  }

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

  if (item.type === 'archive') {
    const notesFilename = item.files?.notes || item.files?.other || null;
    return {
      id: item.id,
      type: 'archive',
      title: item.title,
      category: item.category,
      version: String(item.version || '').trim(),
      demoUrl: String(item.demoUrl || '').trim(),
      tags: parseTagsInput(item.tags),
      folderPath: item.folderPath,
      files: {
        zip: item.files?.zip || null,
        zipSize: Number.isFinite(Number(item.files?.zipSize))
          ? Math.max(0, Number(item.files.zipSize))
          : 0,
        image: item.files?.image || null,
        notes: notesFilename,
      },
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

function normalizeTrashItem(raw) {
  const originalType = normalizeTypeKey(raw?.originalType || raw?.type);
  const base = normalizeItem({ ...raw, type: originalType });
  const deletedMs = raw?.deletedAt ? new Date(raw.deletedAt).getTime() : NaN;
  const safeDeletedAt = Number.isFinite(deletedMs)
    ? new Date(deletedMs).toISOString()
    : new Date().toISOString();
  const baseDeletedMs = new Date(safeDeletedAt).getTime();
  const expiresMs = raw?.expiresAt ? new Date(raw.expiresAt).getTime() : NaN;
  const safeExpiresAt = Number.isFinite(expiresMs)
    ? new Date(expiresMs).toISOString()
    : new Date(baseDeletedMs + TRASH_RETENTION_MS).toISOString();

  return {
    ...base,
    type: originalType,
    originalType,
    deletedAt: safeDeletedAt,
    expiresAt: safeExpiresAt,
    isBinned: true,
  };
}

function serializeTrashItem(item) {
  const base = serializeItemForIndex(item);
  const originalType = normalizeTypeKey(item.originalType || item.type);
  const deletedAt = item.deletedAt || new Date().toISOString();
  const expiresAt =
    item.expiresAt || new Date(new Date(deletedAt).getTime() + TRASH_RETENTION_MS).toISOString();
  return {
    ...base,
    type: originalType,
    originalType,
    deletedAt,
    expiresAt,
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
    apiMessage = redactSensitiveTokens(payload.message || '');
  } catch {
    apiMessage = redactSensitiveTokens(response.statusText || 'Request failed');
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
    sizeKB: Number.isFinite(Number(repoData.size)) ? Math.max(0, Number(repoData.size)) : 0,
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

/**
 * Fetches trash/index.json gracefully (treats 404 as empty array []).
 */
async function fetchTrashIndexFromGitHub(rawCfg = state.config) {
  const indexPath = state.manifest.indexes?.trash?.path || TRASH_INDEX_PATH;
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
    items: arr.map(normalizeTrashItem),
    sha: file.sha,
    exists: true,
  };
}

async function commitTrashIndexToGitHub(items, sha, commitMessage, cfg = state.config) {
  const indexPath = state.manifest.indexes?.trash?.path || TRASH_INDEX_PATH;
  const serialized = items.map(serializeTrashItem);
  const base64 = encodeBase64UTF8(`${JSON.stringify(serialized, null, 2)}\n`);
  return putGitHubBase64File(indexPath, base64, commitMessage, sha, cfg);
}

async function deleteItemFilesFromGitHub(item, commitPrefix, cfg = state.config) {
  if (!item) return;
  if (item.folderPath) {
    await deleteGitHubFolderContents(item.folderPath, commitPrefix, cfg);
    if (item.files?.image) {
      invalidateImageCachePath(`${item.folderPath}/${item.files.image}`, cfg);
    }
  } else if (item.legacyImagePath) {
    await deleteGitHubFile(item.legacyImagePath, `${commitPrefix}: remove legacy image`, null, cfg);
    invalidateImageCachePath(item.legacyImagePath, cfg);
  }
  state.codeCache.delete(getItemCacheKey(item));
}

async function commitManifestToGitHub(manifest, sha, commitMessage, cfg = state.config) {
  const cleanManifest = normalizeManifestObject(manifest);
  const base64 = encodeBase64UTF8(`${JSON.stringify(cleanManifest, null, 2)}\n`);
  return putGitHubBase64File(MANIFEST_FILE_PATH, base64, commitMessage, sha, cfg);
}

/**
 * Fetches live repository size (in KB) from GET /repos/{owner}/{repo}
 * and caches it per workspace in localStorage.
 */
async function fetchRepoSizeFromGitHub(cfg = state.config) {
  if (!hasRepoConfig(cfg)) return null;
  const owner = encodeURIComponent(cfg.owner);
  const repo = encodeURIComponent(cfg.repo);
  const res = await fetch(`${GITHUB_API_BASE}/repos/${owner}/${repo}?_t=${Date.now()}`, {
    headers: buildGitHubHeaders(cfg.token),
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!Number.isFinite(Number(data?.size))) return null;
  const sizeKB = Math.max(0, Number(data.size));
  writeCachedRepoSize(sizeKB, cfg);
  return sizeKB;
}

async function refreshRepoSize({ cfg = state.config, manual = false } = {}) {
  if (!hasRepoConfig(cfg)) {
    state.repoSizeKB = null;
    state.repoSizeLoading = false;
    renderRepoStorageMeter();
    return;
  }

  const targetNamespace = getCacheNamespace(cfg);
  const cached = readCachedRepoSize(cfg);
  if (cached !== null && state.repoSizeKB === null) {
    state.repoSizeKB = cached;
    renderRepoStorageMeter();
  }

  state.repoSizeLoading = true;
  renderRepoStorageMeter();
  try {
    const freshSize = await fetchRepoSizeFromGitHub(cfg);
    if (getCacheNamespace(state.config) !== targetNamespace) return;
    if (freshSize !== null) {
      state.repoSizeKB = freshSize;
      if (manual) {
        showToast(`Repository size updated (${formatRepoSizeFromKB(freshSize)}).`, 'success');
      }
    }
  } catch {
    if (manual && getCacheNamespace(state.config) === targetNamespace) {
      showToast('Could not refresh repository size right now.', 'error');
    }
  } finally {
    if (getCacheNamespace(state.config) === targetNamespace) {
      state.repoSizeLoading = false;
      renderRepoStorageMeter();
    }
  }
}

/**
 * Authenticated large binary fetch (up to 25 MB) for private & public GitHub repos.
 * Primary: Contents API with `Accept: application/vnd.github.raw+json`.
 * Fallback: Git Blobs API (`GET /repos/{owner}/{repo}/git/blobs/{sha}` with `Accept: application/vnd.github.raw`),
 * which reliably streams files > 1 MB even when Contents API raw responses are restricted.
 */
async function fetchPrivateGitHubFileBlob(workspace, filePath) {
  const cfg = sanitizeRepoConfig(workspace || state.config);
  if (!hasRepoConfig(cfg) || !filePath) {
    throw new Error('Workspace repository or file path is missing.');
  }

  const owner = encodeURIComponent(cfg.owner);
  const repo = encodeURIComponent(cfg.repo);
  const branch = encodeURIComponent(cfg.branch || 'main');
  const encodedPath = encodeRepoPath(filePath);

  const rawHeaders = {
    Accept: 'application/vnd.github.raw+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (cfg.token) {
    rawHeaders.Authorization = `Bearer ${cfg.token}`;
  }

  const contentsUrl = `${GITHUB_API_BASE}/repos/${owner}/${repo}/contents/${encodedPath}?ref=${branch}`;
  let contentsErrStatus = 0;

  try {
    const res = await fetch(contentsUrl, {
      headers: rawHeaders,
      cache: 'no-store',
    });
    if (res.ok) {
      return await res.blob();
    }
    contentsErrStatus = res.status;
    if (res.status === 401) {
      throw new Error(await parseGitHubError(res));
    }
  } catch (err) {
    if (contentsErrStatus === 401) {
      throw err;
    }
  }

  // Fallback for large binary blobs (>1 MB): resolve file SHA from parent directory listing, then stream via Git Blobs API
  const pathSegments = String(filePath).split('/').filter(Boolean);
  const targetName = pathSegments.pop() || '';
  const parentDir = pathSegments.join('/');
  const folderFiles = await listGitHubFolderFiles(parentDir, cfg);
  const matchedFile = folderFiles.find((f) => f.name === targetName || f.path === filePath);

  if (!matchedFile || !matchedFile.sha) {
    throw new Error(
      `Could not locate "${targetName || filePath}" in ${cfg.owner}/${cfg.repo} (branch "${cfg.branch}").`
    );
  }

  const blobHeaders = {
    Accept: 'application/vnd.github.raw',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (cfg.token) {
    blobHeaders.Authorization = `Bearer ${cfg.token}`;
  }

  const blobUrl = `${GITHUB_API_BASE}/repos/${owner}/${repo}/git/blobs/${encodeURIComponent(
    matchedFile.sha
  )}`;
  const blobRes = await fetch(blobUrl, {
    headers: blobHeaders,
    cache: 'no-store',
  });

  if (!blobRes.ok) {
    throw new Error(await parseGitHubError(blobRes));
  }

  return blobRes.blob();
}

async function downloadPrivateGitHubFile(workspace, filePath, filename) {
  const blob = await fetchPrivateGitHubFileBlob(workspace, filePath);
  const safeName = filename || String(filePath).split('/').pop() || 'archive.zip';
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = safeName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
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

async function idbGetAllImageStats() {
  const db = await openImageCacheDB();
  if (!db) return { bytes: 0, count: 0 };
  return new Promise((resolve) => {
    let bytes = 0;
    let count = 0;
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, 'readonly');
      const store = tx.objectStore(IMAGE_STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          const val = cursor.value;
          count += 1;
          if (val?.blob && typeof val.blob.size === 'number') {
            bytes += val.blob.size;
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve({ bytes, count });
      tx.onerror = () => resolve({ bytes, count });
      tx.onabort = () => resolve({ bytes, count });
    } catch {
      resolve({ bytes: 0, count: 0 });
    }
  });
}

async function idbClearAllImages() {
  const db = await openImageCacheDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IMAGE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IMAGE_STORE_NAME);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function calculateLocalStorageCacheBytes() {
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CACHE_PREFIX)) {
        const val = localStorage.getItem(key) || '';
        bytes += (key.length + val.length) * 2; // UTF-16 code units
      }
    }
  } catch {
    return 0;
  }
  return bytes;
}

function clearAllLocalStorageMetadataCache() {
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CACHE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Ignore storage errors
  }
}

function formatCacheBytes(bytes) {
  const size = Math.max(0, Number(bytes) || 0);
  if (size === 0) return '0 B';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(2)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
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
  titleEl.textContent = redactSensitiveTokens(title);
  body.appendChild(titleEl);

  if (message) {
    const msgEl = document.createElement('div');
    msgEl.className = 'toast-message';
    msgEl.textContent = redactSensitiveTokens(message);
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
  dom.errorBannerTitle.textContent = redactSensitiveTokens(title);
  dom.errorBannerMessage.textContent = redactSensitiveTokens(message);
  dom.errorBanner.hidden = false;
}

function hideErrorBanner() {
  dom.errorBanner.hidden = true;
}

/* ============================================================================
   View-Based Lazy Loading + Instant Browser Cache + Smart Background Sync
   ============================================================================ */

function getRequiredTypesForView(view = state.activeView) {
  const allowed = getAllowedTypesForWorkspace();
  if (INDEX_TYPES[view] && allowed.includes(view)) {
    return [view];
  }
  return [...allowed];
}

function isActiveViewLoading() {
  if (state.isManifestLoading) return true;
  if (state.activeView === 'trash') {
    return state.trashLoading && !state.trashLoaded;
  }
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

  // Also hydrate cached trash index if present
  const cachedTrash = readCachedTrashIndex(state.config);
  if (cachedTrash) {
    state.trashItems = cachedTrash.items;
    state.trashSyncedTimestamp = cachedTrash.manifestUpdatedAt;
    state.trashLoaded = true;
  }

  if (view === 'trash') {
    if (cachedTrash || (state.manifest.indexes?.trash?.count || 0) === 0) {
      if (!cachedTrash) {
        state.trashItems = [];
        state.trashLoaded = true;
      }
      state.syncStatus = 'cached';
      return true;
    }
    return false;
  }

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
 * Loads trash/index.json on demand or in the background and runs Stage A / Stage B grace checks.
 */
async function ensureTrashIndexLoaded({ force = false, background = false } = {}) {
  if (!hasRepoConfig()) return;

  const targetNamespace = getCacheNamespace(state.config);
  const manifestTrashMeta = state.manifest.indexes?.trash;
  const manifestUpdatedAt = manifestTrashMeta?.updatedAt || null;
  const manifestCount = manifestTrashMeta?.count ?? 0;

  if (!force && !state.trashLoaded) {
    const cached = readCachedTrashIndex(state.config);
    if (cached) {
      state.trashItems = cached.items;
      state.trashSyncedTimestamp = cached.manifestUpdatedAt;
      state.trashLoaded = true;
    }
  }

  const isTimestampStale = Boolean(
    manifestUpdatedAt && state.trashSyncedTimestamp !== manifestUpdatedAt
  );
  const isCountMismatch = state.trashItems.length !== manifestCount;

  // Optimization: if manifest explicitly says 0 and we have 0 and not forced, no fetch needed
  if (!force && !state.isLegacyManifest && manifestCount === 0 && state.trashItems.length === 0) {
    state.trashLoaded = true;
    state.trashSyncedTimestamp = manifestUpdatedAt;
    evaluateRecycleBinNotificationsAndGrace();
    return;
  }

  const needsFetch =
    force || !state.trashLoaded || isTimestampStale || isCountMismatch || state.isLegacyManifest;

  if (!needsFetch) {
    evaluateRecycleBinNotificationsAndGrace();
    return;
  }

  state.trashLoading = true;
  if (!background) {
    setSyncIndicator(true);
    renderAll();
  }

  try {
    const res = await fetchTrashIndexFromGitHub(state.config);
    if (getCacheNamespace(state.config) !== targetNamespace) return;

    state.trashItems = res.items;
    state.trashSha = res.sha;
    state.trashLoaded = true;
    const syncedStamp = manifestUpdatedAt || new Date().toISOString();
    state.trashSyncedTimestamp = syncedStamp;
    if (state.manifest.indexes?.trash) {
      state.manifest.indexes.trash.count = res.items.length;
    }
    writeCachedTrashIndex(res.items, syncedStamp, state.config);
  } catch (err) {
    if (!background) {
      throw err;
    }
  } finally {
    if (getCacheNamespace(state.config) === targetNamespace) {
      state.trashLoading = false;
      if (!background) {
        setSyncIndicator(false);
      }
      evaluateRecycleBinNotificationsAndGrace();
      renderAll();
    }
  }
}

/**
 * Lazy-loads only the sharded index file(s) needed by `view`:
 * - Sections -> ONLY sections/index.json
 * - Pages    -> ONLY pages/index.json
 * - Recycle Bin -> ONLY trash/index.json
 * - All Items -> Promise.all for any unloaded/stale indexes
 */
async function ensureViewIndexesLoaded(view = state.activeView, { force = false } = {}) {
  if (!hasRepoConfig()) return;
  if (view === 'trash') {
    await ensureTrashIndexLoaded({ force, background: false });
    return;
  }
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
  renderWorkspaceSwitcher();
  renderRepoStorageMeter();

  if (!hasRepoConfig()) {
    resetInMemoryLibraryState();
    hideErrorBanner();
    renderAll();
    return;
  }

  hideErrorBanner();

  // Refresh live repo storage meter in parallel (non-blocking)
  refreshRepoSize({ cfg: state.config });

  if (force) {
    await idbClearImagesForRepo(state.config);
    clearSessionCaches();
    // Invalidate cached index timestamps for unloaded types so switching views later pulls fresh data
    const activeTypes = new Set(
      state.activeView === 'trash' ? [] : getRequiredTypesForView(state.activeView)
    );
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
    if (state.activeView !== 'trash') {
      state.trashLoaded = false;
      state.trashSyncedTimestamp = null;
      try {
        localStorage.removeItem(getTrashCacheKey(state.config));
      } catch {
        // Ignore
      }
    }
  }

  // Zero-delay startup hydration from browser cache
  const hadWarmCache = !force && hydrateFromBrowserCacheForView(state.activeView);
  if (hadWarmCache) {
    renderAll();
    if (state.trashLoaded && state.trashItems.length > 0) {
      evaluateRecycleBinNotificationsAndGrace();
    }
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

  const targetNamespace = getCacheNamespace(state.config);

  try {
    const manifestResult = await fetchManifestFromGitHub(state.config);
    if (getCacheNamespace(state.config) !== targetNamespace) return;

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
      if (state.activeView === 'trash') {
        await ensureTrashIndexLoaded({ force, background: false });
      }
    } else {
      // Lazy-load ONLY the index(es) needed by the currently active view
      await ensureViewIndexesLoaded(state.activeView, { force });
    }

    if (getCacheNamespace(state.config) !== targetNamespace) return;

    // Background Recycle Bin check for Stage A (3-day warning) & Stage B (1-hour grace auto-purge)
    if (state.activeView !== 'trash') {
      const trashCountInManifest = state.manifest.indexes?.trash?.count || 0;
      const hasCachedTrashOrGrace =
        state.trashItems.length > 0 || Object.keys(readBinGraceMap(state.config)).length > 0;
      if (trashCountInManifest > 0 || hasCachedTrashOrGrace || state.isLegacyManifest) {
        ensureTrashIndexLoaded({ force, background: true });
      } else {
        state.trashItems = [];
        state.trashLoaded = true;
        evaluateRecycleBinNotificationsAndGrace();
      }
    }

    state.syncStatus = 'synced';
    if (!silent) {
      const total = getManifestTotalCount();
      const isVault = getActiveWorkspaceMode() === 'zip-vault';
      showToast(
        isVault ? 'Vault synced' : 'Library synced',
        manifestResult.exists
          ? `Synced ${total} ${isVault ? (total === 1 ? 'archive' : 'archives') : total === 1 ? 'item' : 'items'} with GitHub.`
          : isVault
            ? 'Connected to repository. Upload your first ZIP archive to initialize archives/index.json.'
            : 'Connected to repository. Add your first section or page to initialize data.json.',
        'success',
        2800
      );
    }
  } catch (err) {
    if (getCacheNamespace(state.config) !== targetNamespace) return;
    state.isManifestLoading = false;
    state.syncStatus = hadWarmCache ? 'cached' : 'error';
    showErrorBanner('GitHub sync failed', err.message);
    if (!silent || !hadWarmCache) {
      showToast('Sync failed', err.message, 'error', 6000);
    }
  } finally {
    if (getCacheNamespace(state.config) === targetNamespace) {
      setSyncIndicator(false);
      renderAll();
    }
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

    const existingTrash = await fetchTrashIndexFromGitHub(state.config);
    newManifest.indexes.trash = {
      path: TRASH_INDEX_PATH,
      count: existingTrash.items.length,
      updatedAt: nowIso,
    };
    state.trashItems = existingTrash.items;
    state.trashSha = existingTrash.sha;
    state.trashLoaded = true;
    state.trashSyncedTimestamp = nowIso;
    writeCachedTrashIndex(existingTrash.items, nowIso, state.config);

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

function getManifestTrashCount() {
  if (state.trashLoaded) {
    return state.trashItems.length;
  }
  return state.manifest.indexes?.trash?.count || 0;
}

function getManifestTotalCount() {
  const allowed = getAllowedTypesForWorkspace();
  return allowed.reduce((sum, type) => sum + getManifestTypeCount(type), 0);
}

function getItemsForActiveView() {
  if (state.activeView === 'trash') {
    return state.trashItems || [];
  }
  const allowed = getAllowedTypesForWorkspace();
  if (INDEX_TYPES[state.activeView] && allowed.includes(state.activeView)) {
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

  const grouped = new Map();
  scoped.forEach((item) => {
    item.tags.forEach((tag) => {
      const cleaned = sanitizeSingleTag(tag);
      if (!cleaned) return;
      const lower = cleaned.toLowerCase();
      const existing = grouped.get(lower);
      if (existing) {
        existing.count += 1;
      } else {
        grouped.set(lower, { tag: cleaned, count: 1 });
      }
    });
  });

  return Array.from(grouped.values())
    .sort((a, b) => a.tag.localeCompare(b.tag, undefined, { sensitivity: 'base' }))
    .map((entry) => [entry.tag, entry.count]);
}

function getFilteredItems() {
  const query = state.searchQuery.trim().toLowerCase();
  const activeTagLower = state.activeTag ? state.activeTag.toLowerCase() : '';
  const viewItems = getItemsForActiveView();
  const isTrashView = state.activeView === 'trash';

  const filtered = viewItems.filter((item) => {
    if (
      state.activeCategory !== 'all' &&
      normalizeCategoryName(item.category) !== state.activeCategory
    ) {
      return false;
    }
    if (
      activeTagLower &&
      !item.tags.some((t) => String(t || '').toLowerCase() === activeTagLower)
    ) {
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
    const timeA = new Date(isTrashView ? a.deletedAt || a.createdAt : a.createdAt).getTime() || 0;
    const timeB = new Date(isTrashView ? b.deletedAt || b.createdAt : b.createdAt).getTime() || 0;
    return state.sortBy === 'oldest' ? timeA - timeB : timeB - timeA;
  });

  return filtered;
}

/* ============================================================================
   Rendering Functions
   ============================================================================ */

function renderRepoStorageMeter() {
  const configured = hasRepoConfig();
  const sizeKB = state.repoSizeKB;

  if (!configured) {
    if (dom.repoStorageCard) dom.repoStorageCard.hidden = true;
    if (dom.wsMicroStorageTrack) dom.wsMicroStorageTrack.hidden = true;
    if (dom.settingsRepoStorageRepo) {
      dom.settingsRepoStorageRepo.textContent = 'No active GitHub repository connected.';
    }
    if (dom.settingsRepoStorageText) dom.settingsRepoStorageText.textContent = '— / 1.5 GB';
    if (dom.settingsRepoStorageFill) {
      dom.settingsRepoStorageFill.style.width = '0%';
      dom.settingsRepoStorageFill.className = 'storage-bar-fill is-safe';
    }
    if (dom.settingsRepoStorageTrack) dom.settingsRepoStorageTrack.setAttribute('aria-valuenow', '0');
    if (dom.settingsRepoStorageHint) dom.settingsRepoStorageHint.hidden = true;
    if (dom.refreshRepoSizeBtn) dom.refreshRepoSizeBtn.disabled = true;
    renderSettingsSidebarBadges();
    return;
  }

  if (dom.repoStorageCard) dom.repoStorageCard.hidden = false;
  if (dom.wsMicroStorageTrack) dom.wsMicroStorageTrack.hidden = false;
  if (dom.refreshRepoSizeBtn) dom.refreshRepoSizeBtn.disabled = state.repoSizeLoading;
  if (dom.settingsRepoStorageRepo) {
    const accessLabel = state.config.token ? 'Read & write' : 'Read-only';
    dom.settingsRepoStorageRepo.textContent = `${state.config.owner}/${state.config.repo} (${state.config.branch}) · ${accessLabel}`;
  }

  if (sizeKB === null || !Number.isFinite(sizeKB)) {
    const placeholderText = state.repoSizeLoading ? 'Checking...' : '— / 1.5 GB';
    if (dom.repoStorageText) dom.repoStorageText.textContent = placeholderText;
    if (dom.repoStorageBarFill) {
      dom.repoStorageBarFill.style.width = '0%';
      dom.repoStorageBarFill.className = 'storage-bar-fill is-safe';
    }
    if (dom.repoStorageBarTrack) dom.repoStorageBarTrack.setAttribute('aria-valuenow', '0');
    if (dom.repoStorageHint) dom.repoStorageHint.hidden = true;

    if (dom.wsMicroStorageFill) {
      dom.wsMicroStorageFill.style.width = '0%';
      dom.wsMicroStorageFill.className = 'ws-micro-storage-fill is-safe';
    }

    if (dom.settingsRepoStorageText) dom.settingsRepoStorageText.textContent = placeholderText;
    if (dom.settingsRepoStorageFill) {
      dom.settingsRepoStorageFill.style.width = '0%';
      dom.settingsRepoStorageFill.className = 'storage-bar-fill is-safe';
    }
    if (dom.settingsRepoStorageTrack) dom.settingsRepoStorageTrack.setAttribute('aria-valuenow', '0');
    if (dom.settingsRepoStorageHint) dom.settingsRepoStorageHint.hidden = true;
    renderSettingsSidebarBadges();
    return;
  }

  const pct = Math.min(100, Math.max(sizeKB > 0 ? 1.5 : 0, (sizeKB / REPO_SIZE_TARGET_KB) * 100));
  let levelClass = 'is-safe';
  let hintText = '';

  if (sizeKB > REPO_SIZE_DANGER_KB) {
    levelClass = 'is-danger';
    hintText = 'Getting full — consider creating Repo 2';
  } else if (sizeKB >= REPO_SIZE_WARN_KB) {
    levelClass = 'is-warn';
    hintText = 'Approaching 1.5 GB soft target';
  }

  const formattedLabel = `${formatRepoSizeFromKB(sizeKB)} / 1.5 GB`;
  const widthStr = `${pct.toFixed(1)}%`;
  const titleStr = `GitHub repository size: ${formatRepoSizeFromKB(sizeKB)} of 1.5 GB soft target`;

  // 1. Dropdown full meter
  if (dom.repoStorageText) dom.repoStorageText.textContent = formattedLabel;
  if (dom.repoStorageBarFill) {
    dom.repoStorageBarFill.style.width = widthStr;
    dom.repoStorageBarFill.className = `storage-bar-fill ${levelClass}`;
  }
  if (dom.repoStorageBarTrack) {
    dom.repoStorageBarTrack.setAttribute('aria-valuenow', String(Math.round(pct)));
    dom.repoStorageBarTrack.title = titleStr;
  }
  if (dom.repoStorageHint) {
    if (hintText) {
      dom.repoStorageHint.textContent = hintText;
      dom.repoStorageHint.className = `storage-meter-hint ${levelClass}`;
      dom.repoStorageHint.hidden = false;
    } else {
      dom.repoStorageHint.hidden = true;
    }
  }

  // 2. Micro 3px progress bar along bottom edge of Workspace Switcher button
  if (dom.wsMicroStorageFill) {
    dom.wsMicroStorageFill.style.width = widthStr;
    dom.wsMicroStorageFill.className = `ws-micro-storage-fill ${levelClass}`;
  }
  if (dom.workspaceSwitcherBtn) {
    dom.workspaceSwitcherBtn.title = `${state.config.owner}/${state.config.repo} · ${formattedLabel}`;
  }

  // 3. Settings > Storage & Cache card
  if (dom.settingsRepoStorageText) dom.settingsRepoStorageText.textContent = formattedLabel;
  if (dom.settingsRepoStorageFill) {
    dom.settingsRepoStorageFill.style.width = widthStr;
    dom.settingsRepoStorageFill.className = `storage-bar-fill ${levelClass}`;
  }
  if (dom.settingsRepoStorageTrack) {
    dom.settingsRepoStorageTrack.setAttribute('aria-valuenow', String(Math.round(pct)));
    dom.settingsRepoStorageTrack.title = titleStr;
  }
  if (dom.settingsRepoStorageHint) {
    if (hintText) {
      dom.settingsRepoStorageHint.textContent = hintText;
      dom.settingsRepoStorageHint.className = `storage-meter-hint ${levelClass}`;
      dom.settingsRepoStorageHint.hidden = false;
    } else {
      dom.settingsRepoStorageHint.hidden = true;
    }
  }

  renderSettingsSidebarBadges();
}

function closeWorkspaceSwitcher() {
  if (!state.workspaceSwitcherOpen) return;
  state.workspaceSwitcherOpen = false;
  if (dom.workspaceSwitcherMenu) {
    dom.workspaceSwitcherMenu.hidden = true;
  }
  if (dom.workspaceSwitcherBtn) {
    dom.workspaceSwitcherBtn.setAttribute('aria-expanded', 'false');
    dom.workspaceSwitcherBtn.classList.remove('is-open');
  }
}

function toggleWorkspaceSwitcher() {
  if (!dom.workspaceSwitcherMenu || !dom.workspaceSwitcherBtn) return;
  const nextOpen = !state.workspaceSwitcherOpen;
  state.workspaceSwitcherOpen = nextOpen;
  dom.workspaceSwitcherMenu.hidden = !nextOpen;
  dom.workspaceSwitcherBtn.setAttribute('aria-expanded', String(nextOpen));
  dom.workspaceSwitcherBtn.classList.toggle('is-open', nextOpen);
  if (nextOpen) {
    renderWorkspaceSwitcher();
    updateSidebarRepoStatus();
  }
}

function renderWorkspaceSwitcher() {
  if (!dom.activeWorkspaceName || !dom.workspaceSwitcherList) return;

  const active = getActiveWorkspace();
  if (!active) {
    dom.activeWorkspaceName.textContent = 'No Workspace';
    if (dom.activeWorkspaceModeBadge) {
      dom.activeWorkspaceModeBadge.hidden = true;
    }
    if (dom.workspaceSwitcherBtn) {
      dom.workspaceSwitcherBtn.title = 'Connect a GitHub repository';
    }
  } else {
    const modeCfg = WORKSPACE_MODES[normalizeWorkspaceMode(active.mode)];
    dom.activeWorkspaceName.textContent = active.name;
    if (dom.activeWorkspaceModeBadge) {
      dom.activeWorkspaceModeBadge.textContent = modeCfg.badgeLabel;
      dom.activeWorkspaceModeBadge.className = `workspace-mode-badge is-mode-${modeCfg.key}`;
      dom.activeWorkspaceModeBadge.hidden = false;
    }
  }

  dom.workspaceSwitcherList.textContent = '';

  if (state.workspaces.length === 0) {
    const emptyEl = document.createElement('div');
    emptyEl.className = 'workspace-menu-empty';
    emptyEl.textContent = 'No workspaces configured yet.';
    dom.workspaceSwitcherList.appendChild(emptyEl);
    return;
  }

  state.workspaces.forEach((ws) => {
    const isActive = ws.id === state.activeWorkspaceId;
    const modeCfg = WORKSPACE_MODES[normalizeWorkspaceMode(ws.mode)];

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `workspace-menu-item${isActive ? ' is-active' : ''}`;
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', String(isActive));

    const info = document.createElement('div');
    info.className = 'workspace-menu-item-info';

    const topRow = document.createElement('div');
    topRow.className = 'workspace-menu-item-top';

    const nameEl = document.createElement('span');
    nameEl.className = 'workspace-menu-item-name';
    nameEl.textContent = ws.name;
    topRow.appendChild(nameEl);

    const badgeEl = document.createElement('span');
    badgeEl.className = `workspace-mode-badge is-mode-${modeCfg.key}`;
    badgeEl.textContent = modeCfg.badgeLabel;
    topRow.appendChild(badgeEl);

    const repoEl = document.createElement('div');
    repoEl.className = 'workspace-menu-item-repo';
    repoEl.textContent = `${ws.owner}/${ws.repo}`;

    info.appendChild(topRow);
    info.appendChild(repoEl);
    btn.appendChild(info);

    if (isActive) {
      const checkEl = document.createElement('span');
      checkEl.className = 'workspace-menu-check';
      checkEl.setAttribute('aria-hidden', 'true');
      checkEl.textContent = '✓';
      btn.appendChild(checkEl);
    }

    btn.addEventListener('click', () => {
      switchWorkspace(ws.id);
    });

    dom.workspaceSwitcherList.appendChild(btn);
  });
}

async function switchWorkspace(workspaceId) {
  closeWorkspaceSwitcher();
  const target = state.workspaces.find((ws) => ws.id === workspaceId);
  if (!target) return;

  if (state.activeWorkspaceId === target.id && hasRepoConfig()) {
    closeMobileSidebar();
    return;
  }

  state.activeWorkspaceId = target.id;
  syncActiveConfigFromWorkspace();
  saveWorkspacesToStorage();

  // Cleanly reset filters, pagination, active view, and in-memory caches for the new repo
  state.activeView = getDefaultViewForWorkspace();
  state.lastActiveNonTrashView = state.activeView;
  state.activeCategory = 'all';
  state.activeTag = null;
  state.searchQuery = '';
  resetPagination();
  if (dom.searchInput) dom.searchInput.value = '';
  try {
    sessionStorage.setItem(VIEW_STORAGE_KEY, state.activeView);
  } catch {
    // Ignore
  }

  resetInMemoryLibraryState();
  state.repoSizeKB = readCachedRepoSize(state.config);
  closeMobileSidebar();
  renderAll();

  await loadLibrary({ force: false, silent: true });
}

function updateSidebarRepoStatus() {
  if (!hasRepoConfig()) {
    if (dom.wsDropdownRepo) dom.wsDropdownRepo.textContent = 'Not configured';
    if (dom.wsDropdownMeta) {
      dom.wsDropdownMeta.textContent = 'Connect a GitHub repository';
      dom.wsDropdownMeta.className = 'ws-dropdown-meta';
    }
    dom.refreshBtn.disabled = true;
    renderRepoStorageMeter();
    return;
  }

  if (dom.wsDropdownRepo) {
    dom.wsDropdownRepo.textContent = `${state.config.owner}/${state.config.repo}`;
  }
  const syncLabel =
    state.syncStatus === 'cached'
      ? 'Cached'
      : state.syncStatus === 'synced'
        ? 'Synced'
        : state.syncStatus === 'syncing'
          ? 'Syncing'
          : '';
  const suffix = syncLabel ? ` · ${syncLabel}` : '';

  if (dom.wsDropdownMeta) {
    if (state.config.token) {
      dom.wsDropdownMeta.textContent = `Branch: ${state.config.branch}${suffix}`;
      dom.wsDropdownMeta.className = 'ws-dropdown-meta is-connected';
    } else {
      dom.wsDropdownMeta.textContent = `Branch: ${state.config.branch} · Read-only`;
      dom.wsDropdownMeta.className = 'ws-dropdown-meta is-readonly';
    }
  }

  dom.refreshBtn.disabled = state.isManifestLoading || state.loadingTypes.size > 0;
  renderRepoStorageMeter();
}

function renderSidebarNavCounts() {
  ensureValidActiveViewForWorkspace();
  const mode = getActiveWorkspaceMode();
  const modeCfg = getActiveWorkspaceModeConfig();
  const activeWs = getActiveWorkspace();

  const sectionsCount = getManifestTypeCount('section');
  const pagesCount = getManifestTypeCount('page');
  const archivesCount = getManifestTypeCount('archive');
  const totalCount = getManifestTotalCount();
  const trashCount = getManifestTrashCount();

  dom.countAllItems.textContent = String(totalCount);
  dom.countSections.textContent = String(sectionsCount);
  dom.countPages.textContent = String(pagesCount);
  if (dom.countArchives) {
    dom.countArchives.textContent = String(archivesCount);
  }

  // Mode-aware sidebar navigation visibility & labels
  if (mode === 'code-both') {
    dom.navAllItemsBtn.hidden = false;
    dom.navSectionsBtn.hidden = false;
    dom.navPagesBtn.hidden = false;
    if (dom.navArchivesBtn) dom.navArchivesBtn.hidden = true;
    if (dom.navAllItemsLabel) dom.navAllItemsLabel.textContent = 'All Items';
    if (dom.navSectionsLabel) dom.navSectionsLabel.textContent = 'Sections';
    if (dom.navPagesLabel) dom.navPagesLabel.textContent = 'Pages';
  } else if (mode === 'code-sections') {
    dom.navAllItemsBtn.hidden = true;
    dom.navSectionsBtn.hidden = false;
    dom.navPagesBtn.hidden = true;
    if (dom.navArchivesBtn) dom.navArchivesBtn.hidden = true;
    if (dom.navSectionsLabel) dom.navSectionsLabel.textContent = 'All Sections';
  } else if (mode === 'code-pages') {
    dom.navAllItemsBtn.hidden = true;
    dom.navSectionsBtn.hidden = true;
    dom.navPagesBtn.hidden = false;
    if (dom.navArchivesBtn) dom.navArchivesBtn.hidden = true;
    if (dom.navPagesLabel) dom.navPagesLabel.textContent = 'All Pages';
  } else if (mode === 'zip-vault') {
    dom.navAllItemsBtn.hidden = true;
    dom.navSectionsBtn.hidden = true;
    dom.navPagesBtn.hidden = true;
    if (dom.navArchivesBtn) dom.navArchivesBtn.hidden = false;
    if (dom.navArchivesLabel) dom.navArchivesLabel.textContent = 'All Archives';
  }

  // Mode-aware Add CTA labels
  if (dom.headerAddItemLabel) {
    dom.headerAddItemLabel.textContent = modeCfg.addLabel;
  }
  if (dom.prefQuickAddLabel) {
    dom.prefQuickAddLabel.textContent = mode === 'zip-vault' ? 'Add New Archive' : 'Add New Item';
  }

  dom.navAllItemsBtn.classList.toggle('is-active', state.activeView === 'all');
  dom.navSectionsBtn.classList.toggle('is-active', state.activeView === 'section');
  dom.navPagesBtn.classList.toggle('is-active', state.activeView === 'page');
  if (dom.navArchivesBtn) {
    dom.navArchivesBtn.classList.toggle('is-active', state.activeView === 'archive');
  }
  renderSettingsSidebarBadges();

  if (dom.topbarWorkspaceRoot) {
    dom.topbarWorkspaceRoot.textContent = activeWs ? activeWs.name : 'Library';
  }

  const viewTitleMap = {
    all: 'All Items',
    section: mode === 'code-sections' ? 'All Sections' : 'Sections',
    page: mode === 'code-pages' ? 'All Pages' : 'Pages',
    archive: 'All Archives',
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

  if (mode === 'zip-vault') {
    dom.workspaceTitle.textContent = activeWs ? activeWs.name : 'ZIP / Theme Vault';
    if (dom.librarySummaryText) {
      dom.librarySummaryText.textContent =
        'Store WordPress themes, plugins, HTML templates, and ZIP archives (up to 25 MB) directly in your GitHub repository.';
    }
    if (dom.searchInput) {
      dom.searchInput.placeholder = 'Search archives by title...';
    }
  } else {
    dom.workspaceTitle.textContent =
      state.activeView === 'section'
        ? 'UI Sections'
        : state.activeView === 'page'
          ? 'Full Pages'
          : 'Code Library';
    if (dom.librarySummaryText) {
      dom.librarySummaryText.textContent =
        'Organize reusable UI sections and full-page layouts into structured GitHub folders with on-demand loading.';
    }
    if (dom.searchInput) {
      dom.searchInput.placeholder = 'Search by title...';
    }
  }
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
  if (item.type === 'archive') {
    const wrap = document.createElement('div');
    wrap.className = 'card-fallback-preview card-fallback-archive';

    const top = document.createElement('div');
    top.className = 'card-fallback-top';
    top.textContent = 'ZIP Archive';

    const filesRow = document.createElement('div');
    filesRow.className = 'card-fallback-files';

    const zipChip = document.createElement('span');
    zipChip.className = 'card-fallback-file';
    zipChip.textContent = item.files?.zip || 'archive.zip';
    filesRow.appendChild(zipChip);

    if (item.files?.zipSize) {
      const sizeChip = document.createElement('span');
      sizeChip.className = 'card-fallback-file tabular-nums';
      sizeChip.textContent = formatFileSize(item.files.zipSize);
      filesRow.appendChild(sizeChip);
    }

    if (item.version) {
      const verChip = document.createElement('span');
      verChip.className = 'card-fallback-file';
      verChip.textContent = item.version;
      filesRow.appendChild(verChip);
    }

    const pathEl = document.createElement('div');
    pathEl.className = 'card-fallback-path';
    pathEl.textContent = item.folderPath ? `${item.folderPath}/` : 'archives/';

    wrap.appendChild(top);
    wrap.appendChild(filesRow);
    wrap.appendChild(pathEl);
    return wrap;
  }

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

function createSvgIcon(paths, { size = 14, viewBox = '0 0 24 24', fill = 'none', strokeWidth = 2 } = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('fill', fill);
  svg.setAttribute('stroke', fill === 'none' ? 'currentColor' : 'none');
  if (fill === 'none') {
    svg.setAttribute('stroke-width', String(strokeWidth));
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
  }
  svg.setAttribute('aria-hidden', 'true');

  paths.forEach(([tag, attrs]) => {
    const el = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    svg.appendChild(el);
  });

  return svg;
}

function createCardMediaBadges(item, { includeVersion = true } = {}) {
  if (item.type === 'archive') {
    const wrap = document.createElement('div');
    wrap.className = 'card-media-badges';
    wrap.setAttribute('aria-hidden', 'true');

    const sizeLabel = item.files?.zipSize
      ? `ZIP · ${formatFileSize(item.files.zipSize)}`
      : 'ZIP';
    const zipPill = document.createElement('span');
    zipPill.className = 'card-media-badge card-media-badge-zip tabular-nums';
    zipPill.textContent = sizeLabel;
    wrap.appendChild(zipPill);

    if (includeVersion && item.version) {
      const verPill = document.createElement('span');
      verPill.className = 'card-media-badge card-media-badge-version';
      verPill.textContent = item.version;
      wrap.appendChild(verPill);
    }

    return wrap;
  }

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

function setArchiveDownloadButtonBusy(btn, busy) {
  if (!btn) return;
  btn.disabled = busy;
  btn.classList.toggle('is-downloading', busy);
  const spinner = btn.querySelector('.btn-spinner');
  const icon = btn.querySelector('.download-icon');
  const label = btn.querySelector('.btn-label');
  if (spinner) spinner.hidden = !busy;
  if (icon) icon.hidden = busy;
  if (label) {
    label.textContent = busy ? 'Downloading...' : 'Download ZIP';
  }
}

async function triggerArchiveDownload(item, triggerBtn = null) {
  if (!item || item.type !== 'archive') return;
  if (!item.folderPath || !item.files?.zip) {
    showToast('ZIP file missing', 'This archive does not have a ZIP file attached.', 'warning');
    return;
  }
  if (state.downloadingItemIds.has(item.id)) return;

  state.downloadingItemIds.add(item.id);
  setArchiveDownloadButtonBusy(triggerBtn, true);
  if (state.viewingItemId === item.id && dom.archiveDetailDownloadBtn && dom.archiveDetailDownloadBtn !== triggerBtn) {
    setArchiveDownloadButtonBusy(dom.archiveDetailDownloadBtn, true);
  }

  try {
    const filePath = `${item.folderPath}/${item.files.zip}`;
    await downloadPrivateGitHubFile(state.config, filePath, item.files.zip);
    showToast('Download started', `Downloaded ${item.files.zip}.`, 'success', 3000);
  } catch (err) {
    showToast('Download failed', err.message || 'Could not download ZIP archive.', 'error', 6000);
  } finally {
    state.downloadingItemIds.delete(item.id);
    setArchiveDownloadButtonBusy(triggerBtn, false);
    if (state.viewingItemId === item.id && dom.archiveDetailDownloadBtn && dom.archiveDetailDownloadBtn !== triggerBtn) {
      setArchiveDownloadButtonBusy(dom.archiveDetailDownloadBtn, false);
    }
  }
}

function getTrashItemExpiryStatus(item, graceMap = null, nowMs = Date.now()) {
  const expiresMs = new Date(item.expiresAt).getTime();
  const remainingMs = Number.isFinite(expiresMs) ? expiresMs - nowMs : TRASH_RETENTION_MS;

  if (remainingMs <= 0) {
    const map = graceMap || readBinGraceMap(state.config);
    const graceDeadline = Number(map[item.id]);
    const graceRemainingMs =
      Number.isFinite(graceDeadline) && graceDeadline > nowMs
        ? graceDeadline - nowMs
        : 0;
    return {
      tier: 'grace',
      remainingMs: 0,
      graceRemainingMs,
      label:
        graceRemainingMs > 0
          ? `Auto-deleting in ${formatGraceDurationText(graceRemainingMs)}`
          : 'Auto-deleting soon',
    };
  }

  const daysLeft = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
  if (remainingMs <= TRASH_EARLY_WARN_MS) {
    const label =
      daysLeft <= 1
        ? remainingMs < 24 * 60 * 60 * 1000
          ? `${Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000)))}h left`
          : '1 day left'
        : `${daysLeft} days left`;
    return {
      tier: 'warning',
      remainingMs,
      graceRemainingMs: 0,
      label,
    };
  }

  return {
    tier: 'safe',
    remainingMs,
    graceRemainingMs: 0,
    label: `${daysLeft} days left`,
  };
}

function buildItemCard(item, { forceBinned = false } = {}) {
  const isBinned = Boolean(forceBinned || item.isBinned);
  const isPage = item.type === 'page';
  const isArchive = item.type === 'archive';
  const graceMap = isBinned ? readBinGraceMap(state.config) : null;
  const expiryStatus = isBinned ? getTrashItemExpiryStatus(item, graceMap) : null;

  const card = document.createElement('article');
  card.className = `section-card${isPage ? ' section-card--page' : ''}${
    isArchive ? ' section-card--archive' : ''
  }${isBinned ? ' section-card--binned' : ''}${
    expiryStatus?.tier === 'grace' ? ' is-grace-urgent' : ''
  }`;

  const previewBtn = document.createElement('button');
  previewBtn.type = 'button';
  previewBtn.className = 'card-preview-trigger';
  previewBtn.setAttribute(
    'aria-label',
    isBinned
      ? `Preview ${item.title} from Recycle Bin`
      : isArchive
        ? `View details for ${item.title}`
        : `View code for ${item.title}`
  );
  previewBtn.addEventListener('click', () => openViewerModal(item.id, { fromTrash: isBinned }));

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
    if (isArchive) {
      const mediaBadges = createCardMediaBadges(item, { includeVersion: false });
      if (mediaBadges) previewBtn.appendChild(mediaBadges);
    }
  }

  const body = document.createElement('div');
  body.className = 'card-body';

  const badgesRow = document.createElement('div');
  badgesRow.className = 'card-badges-row';

  const typeBadge = document.createElement('span');
  typeBadge.className = `item-badge ${
    isArchive ? 'item-badge-archive' : isPage ? 'item-badge-page' : 'item-badge-section'
  }`;
  typeBadge.textContent = INDEX_TYPES[item.type]?.label || 'Section';
  badgesRow.appendChild(typeBadge);

  const catBadge = document.createElement('span');
  catBadge.className = 'item-badge item-badge-category';
  catBadge.textContent = normalizeCategoryName(item.category);
  badgesRow.appendChild(catBadge);

  // Show version pill in ONE spot only: thumbnail overlay when image exists, or badge row when no image exists
  if (isArchive && item.version && !hasImage) {
    const verBadge = document.createElement('span');
    verBadge.className = 'item-badge item-badge-version';
    verBadge.textContent = item.version;
    badgesRow.appendChild(verBadge);
  }

  // Conditional safe Demo link pill aligned to the far right on ZIP Archive dashboard cards
  if (isArchive && !isBinned) {
    const safeDemoHref = sanitizeExternalUrl(item.demoUrl);
    if (safeDemoHref) {
      const demoLink = document.createElement('a');
      demoLink.className = 'card-demo-link';
      demoLink.href = safeDemoHref;
      demoLink.target = '_blank';
      demoLink.rel = 'noopener noreferrer';
      demoLink.title = safeDemoHref;
      demoLink.setAttribute('aria-label', `Open demo link for ${item.title} in a new tab`);
      demoLink.addEventListener('click', (e) => e.stopPropagation());

      const extIcon = createSvgIcon(
        [
          ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
          ['polyline', { points: '15 3 21 3 21 9' }],
          ['line', { x1: '10', y1: '14', x2: '21', y2: '3' }],
        ],
        { size: 11, strokeWidth: 2.2 }
      );
      const demoLabel = document.createElement('span');
      demoLabel.textContent = 'Demo';
      demoLink.appendChild(extIcon);
      demoLink.appendChild(demoLabel);
      badgesRow.appendChild(demoLink);
    }
  }

  body.appendChild(badgesRow);

  if (isBinned && expiryStatus) {
    const expiryRow = document.createElement('div');
    expiryRow.className = 'bin-expiry-row';

    const expiryPill = document.createElement('span');
    expiryPill.className = `bin-expiry-pill is-${expiryStatus.tier} tabular-nums`;
    if (expiryStatus.tier === 'grace') {
      expiryPill.setAttribute('data-bin-grace-id', item.id);
    }
    expiryPill.textContent = expiryStatus.label;
    expiryRow.appendChild(expiryPill);
    body.appendChild(expiryRow);
  }

  const titleBtn = document.createElement('button');
  titleBtn.type = 'button';
  titleBtn.className = 'card-title-btn';
  titleBtn.textContent = item.title;
  titleBtn.addEventListener('click', () => openViewerModal(item.id, { fromTrash: isBinned }));
  body.appendChild(titleBtn);

  if (isBinned) {
    const binMeta = document.createElement('div');
    binMeta.className = 'bin-deleted-meta';

    const deletedLine = document.createElement('span');
    deletedLine.className = 'tabular-nums';
    deletedLine.textContent = `Deleted ${formatDate(item.deletedAt)}`;
    binMeta.appendChild(deletedLine);

    if (item.folderPath) {
      const pathCode = document.createElement('code');
      pathCode.className = 'bin-original-path';
      pathCode.textContent = `${item.folderPath}/`;
      pathCode.title = `${item.folderPath}/`;
      binMeta.appendChild(pathCode);
    }

    body.appendChild(binMeta);
  } else {
    const metaLine = document.createElement('div');
    metaLine.className = 'card-meta-line';

    if (isArchive) {
      if (item.files?.zip) {
        const zipNameSpan = document.createElement('span');
        zipNameSpan.className = 'card-meta-langs';
        zipNameSpan.textContent = item.files.zip;
        metaLine.appendChild(zipNameSpan);

        const sep = document.createElement('span');
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '·';
        metaLine.appendChild(sep);
      }
    } else {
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
    }

    const dateSpan = document.createElement('span');
    dateSpan.className = 'tabular-nums';
    dateSpan.textContent = formatDate(item.createdAt);
    metaLine.appendChild(dateSpan);
    body.appendChild(metaLine);
  }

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

  const leftActions = document.createElement('div');
  leftActions.className = 'card-footer-actions';

  const rightActions = document.createElement('div');
  rightActions.className = 'card-footer-actions';

  if (isBinned) {
    const previewLinkBtn = document.createElement('button');
    previewLinkBtn.type = 'button';
    previewLinkBtn.className = 'card-action-link card-action-primary';
    previewLinkBtn.textContent = 'Preview';
    previewLinkBtn.addEventListener('click', () => openViewerModal(item.id, { fromTrash: true }));
    leftActions.appendChild(previewLinkBtn);

    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'card-action-link card-action-restore';
    restoreBtn.textContent = 'Restore';
    restoreBtn.disabled = state.isSaving || state.isAutoPurgingBin;
    restoreBtn.addEventListener('click', () => handleRestoreTrashItem(item.id));
    rightActions.appendChild(restoreBtn);

    const permDeleteBtn = document.createElement('button');
    permDeleteBtn.type = 'button';
    permDeleteBtn.className = 'card-action-link card-action-danger';
    permDeleteBtn.textContent = 'Delete Permanently';
    permDeleteBtn.disabled = state.isSaving || state.isAutoPurgingBin;
    permDeleteBtn.addEventListener('click', () =>
      openPermanentDeleteModal({ mode: 'single', itemId: item.id })
    );
    rightActions.appendChild(permDeleteBtn);
  } else {
    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'card-action-link card-action-primary';
    viewBtn.textContent = isArchive ? 'View Details' : 'View Code';
    viewBtn.addEventListener('click', () => openViewerModal(item.id));
    leftActions.appendChild(viewBtn);

    if (isArchive) {
      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'card-action-link card-action-download';
      dlBtn.disabled = !item.files?.zip || state.downloadingItemIds.has(item.id);

      const spinner = document.createElement('span');
      spinner.className = 'btn-spinner';
      spinner.setAttribute('aria-hidden', 'true');
      spinner.hidden = !state.downloadingItemIds.has(item.id);

      const dlLabel = document.createElement('span');
      dlLabel.className = 'btn-label';
      dlLabel.textContent = state.downloadingItemIds.has(item.id)
        ? 'Downloading...'
        : 'Download ZIP';

      dlBtn.appendChild(spinner);
      dlBtn.appendChild(dlLabel);
      dlBtn.addEventListener('click', () => triggerArchiveDownload(item, dlBtn));
      leftActions.appendChild(dlBtn);
    } else {
      const liveBtn = document.createElement('button');
      liveBtn.type = 'button';
      liveBtn.className = 'card-action-live';
      liveBtn.title = 'Open Live Preview';
      liveBtn.setAttribute('aria-label', `Open Live Preview for ${item.title}`);

      const playIcon = createSvgIcon(
        [['polygon', { points: '6 4 20 12 6 20 6 4' }]],
        { size: 11, fill: 'currentColor' }
      );
      const liveLabel = document.createElement('span');
      liveLabel.textContent = 'Live';
      liveBtn.appendChild(playIcon);
      liveBtn.appendChild(liveLabel);
      liveBtn.addEventListener('click', () =>
        openViewerModal(item.id, { initialTab: 'preview' })
      );
      leftActions.appendChild(liveBtn);
    }

    rightActions.classList.add('card-footer-icon-actions');

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'card-icon-btn card-icon-btn--edit';
    editBtn.title = 'Edit';
    editBtn.setAttribute('aria-label', 'Edit');
    editBtn.appendChild(
      createSvgIcon(
        [
          ['path', { d: 'M12 20h9' }],
          ['path', { d: 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z' }],
        ],
        { size: 14, strokeWidth: 1.9 }
      )
    );
    editBtn.addEventListener('click', () => openEditItemModal(item.id));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'card-icon-btn card-icon-btn--danger';
    deleteBtn.title = 'Move to Recycle Bin';
    deleteBtn.setAttribute('aria-label', 'Move to Recycle Bin');
    deleteBtn.appendChild(
      createSvgIcon(
        [
          ['polyline', { points: '3 6 5 6 21 6' }],
          ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
        ],
        { size: 14, strokeWidth: 1.9 }
      )
    );
    deleteBtn.addEventListener('click', () => openDeleteModal(item.id));

    rightActions.appendChild(editBtn);
    rightActions.appendChild(deleteBtn);
  }

  footer.appendChild(leftActions);
  footer.appendChild(rightActions);

  card.appendChild(previewBtn);
  card.appendChild(body);
  card.appendChild(footer);

  return card;
}

function resetPagination() {
  state.visibleCount = state.pageSize;
}

function getActiveUnitLabels() {
  if (state.activeView === 'trash') {
    return { unitSingular: 'binned item', unitPlural: 'binned items' };
  }
  const mode = getActiveWorkspaceMode();
  const isVault = mode === 'zip-vault';
  const unitSingular = isVault
    ? 'archive'
    : state.activeView === 'section'
      ? 'section'
      : state.activeView === 'page'
        ? 'page'
        : 'item';
  return { unitSingular, unitPlural: `${unitSingular}s` };
}

function updatePaginationFooter(shownCount, totalCount) {
  if (!dom.paginationFooter || !dom.paginationCounterText || !dom.loadMoreBtn) return;

  if (totalCount <= shownCount || totalCount === 0) {
    dom.paginationFooter.hidden = true;
    return;
  }

  const { unitSingular, unitPlural } = getActiveUnitLabels();
  const remaining = totalCount - shownCount;
  const nextBatchSize = Math.min(state.pageSize, remaining);

  dom.paginationCounterText.textContent = `Showing ${shownCount} of ${totalCount} ${
    totalCount === 1 ? unitSingular : unitPlural
  }`;
  dom.loadMoreBtn.textContent = `Load More (+${nextBatchSize})`;
  dom.paginationFooter.hidden = false;
}

function handleLoadMore() {
  const filtered = getFilteredItems();
  const currentlyShown = dom.sectionsGrid.children.length;
  if (currentlyShown >= filtered.length) {
    updatePaginationFooter(currentlyShown, filtered.length);
    return;
  }

  const nextVisibleCount = Math.min(filtered.length, currentlyShown + state.pageSize);
  state.visibleCount = nextVisibleCount;

  const nextBatch = filtered.slice(currentlyShown, nextVisibleCount);
  const fragment = document.createDocumentFragment();
  nextBatch.forEach((item) => {
    fragment.appendChild(buildItemCard(item));
  });
  // Append smoothly without clearing existing cards or jumping scroll position
  dom.sectionsGrid.appendChild(fragment);
  updatePaginationFooter(dom.sectionsGrid.children.length, filtered.length);
}

function syncPreferencesUI() {
  if (dom.prefPageSizeGroup) {
    dom.prefPageSizeGroup.querySelectorAll('[data-page-size]').forEach((btn) => {
      const val = Number(btn.getAttribute('data-page-size'));
      const active = val === state.pageSize;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
  const isLight = state.theme === 'light';
  if (dom.prefThemeDarkBtn) {
    dom.prefThemeDarkBtn.classList.toggle('is-active', !isLight);
    dom.prefThemeDarkBtn.setAttribute('aria-pressed', String(!isLight));
  }
  if (dom.prefThemeLightBtn) {
    dom.prefThemeLightBtn.classList.toggle('is-active', isLight);
    dom.prefThemeLightBtn.setAttribute('aria-pressed', String(isLight));
  }

  // Image Compression Preferences
  const imgPrefs = ImageCompressionEngine.normalizePrefs(
    state.imageCompressionPrefs || ImageCompressionEngine.loadPrefs()
  );
  state.imageCompressionPrefs = imgPrefs;

  if (dom.prefImgModeGroup) {
    dom.prefImgModeGroup.querySelectorAll('[data-img-mode]').forEach((btn) => {
      const active = btn.getAttribute('data-img-mode') === imgPrefs.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
  if (dom.prefImgModeDesc) {
    if (imgPrefs.mode === 'smart') {
      dom.prefImgModeDesc.textContent =
        'Smart Custom optimizes screenshots with tall-page protection, animated WebP/GIF/SVG preservation, and a Smaller Wins guard.';
    } else if (imgPrefs.mode === 'original') {
      dom.prefImgModeDesc.textContent =
        'Original mode uploads your exact source image file untouched without canvas re-encoding.';
    } else {
      dom.prefImgModeDesc.textContent =
        'Standard mode uses the classic ShelfCode WebP compressor (1280px max width, 0.82 quality).';
    }
  }
  if (dom.prefImgSmartOptions) {
    dom.prefImgSmartOptions.hidden = imgPrefs.mode !== 'smart';
  }
  if (dom.prefImgQualityGroup) {
    dom.prefImgQualityGroup.querySelectorAll('[data-img-quality]').forEach((btn) => {
      const active = btn.getAttribute('data-img-quality') === imgPrefs.qualityPreset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
  if (dom.prefImgMaxWidthGroup) {
    dom.prefImgMaxWidthGroup.querySelectorAll('[data-img-max-width]').forEach((btn) => {
      const active = Number(btn.getAttribute('data-img-max-width')) === imgPrefs.maxWidth;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
  if (dom.prefImgTallGuardToggle) {
    dom.prefImgTallGuardToggle.checked = Boolean(imgPrefs.tallScreenshotGuard);
  }
  if (dom.prefImgSmartWebpToggle) {
    dom.prefImgSmartWebpToggle.checked = Boolean(imgPrefs.smartWebpRecompress);
  }
  if (dom.prefImgTargetSizeGroup) {
    dom.prefImgTargetSizeGroup.querySelectorAll('[data-img-target-size]').forEach((btn) => {
      const active = Number(btn.getAttribute('data-img-target-size')) === imgPrefs.targetSizeKB;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }
}

function updateImageCompressionPrefs(patch) {
  const current = state.imageCompressionPrefs || ImageCompressionEngine.loadPrefs();
  state.imageCompressionPrefs = ImageCompressionEngine.savePrefs({
    ...current,
    ...patch,
  });
  syncPreferencesUI();
}

function setPageSize(nextSize) {
  const validSize = savePageSize(nextSize);
  state.pageSize = validSize;
  resetPagination();
  syncPreferencesUI();
  renderAll();
}

function renderAll() {
  renderWorkspaceSwitcher();
  updateSidebarRepoStatus();
  renderSyncStatusBadge();
  renderCategoryFilterDropdown();
  renderTagFilters();
  renderSidebarNavCounts();
  syncPreferencesUI();
  dom.clearSearchBtn.hidden = state.searchQuery.length === 0;

  // Keep Settings Recycle Bin & Storage panels live when Settings modal is open
  if (dom.settingsModal && !dom.settingsModal.hidden) {
    renderSettingsRecycleBin();
  }

  if (!hasRepoConfig()) {
    cardImageObserver?.disconnect();
    dom.setupState.hidden = false;
    dom.emptyLibraryState.hidden = true;
    dom.loadingGrid.hidden = true;
    dom.sectionsGrid.hidden = true;
    if (dom.paginationFooter) dom.paginationFooter.hidden = true;
    dom.resultsCountText.textContent = 'Not connected';
    closeEmergencyTrashModal();
    return;
  }

  dom.setupState.hidden = true;

  if (isActiveViewLoading()) {
    cardImageObserver?.disconnect();
    dom.loadingGrid.hidden = false;
    dom.emptyLibraryState.hidden = true;
    dom.sectionsGrid.hidden = true;
    if (dom.paginationFooter) dom.paginationFooter.hidden = true;
    dom.resultsCountText.textContent = 'Loading...';
    return;
  }

  dom.loadingGrid.hidden = true;

  const mode = getActiveWorkspaceMode();
  const isVault = mode === 'zip-vault';
  const isTrashView = state.activeView === 'trash';
  const filtered = getFilteredItems();
  const totalInView = getItemsForActiveView().length;
  const totalAll = getManifestTotalCount();
  const hasActiveFilter = Boolean(
    state.searchQuery.trim() || state.activeCategory !== 'all' || state.activeTag
  );

  const { unitSingular, unitPlural } = getActiveUnitLabels();

  if (hasActiveFilter) {
    dom.resultsCountText.textContent = `${filtered.length} of ${totalInView} ${
      totalInView === 1 ? unitSingular : unitPlural
    }`;
  } else {
    dom.resultsCountText.textContent = `${totalInView} ${
      totalInView === 1 ? unitSingular : unitPlural
    }`;
  }

  if (filtered.length === 0) {
    cardImageObserver?.disconnect();
    dom.sectionsGrid.hidden = true;
    if (dom.paginationFooter) dom.paginationFooter.hidden = true;
    dom.emptyLibraryState.hidden = false;

    if (isTrashView) {
      if (totalInView === 0) {
        dom.emptyStateTitle.textContent = 'Recycle Bin is empty';
        dom.emptyStateDesc.textContent =
          'Deleted sections, pages, and ZIP archives are kept safely here for 30 days before permanent deletion from GitHub.';
        dom.emptyPrimaryActionBtn.hidden = true;
        dom.emptyResetFiltersBtn.hidden = true;
      } else {
        dom.emptyStateTitle.textContent = 'No matching binned items';
        dom.emptyStateDesc.textContent =
          'Try adjusting your search query, category filter, or active tag.';
        dom.emptyPrimaryActionBtn.hidden = true;
        dom.emptyResetFiltersBtn.hidden = false;
      }
      return;
    }

    if (totalAll === 0) {
      if (isVault) {
        dom.emptyStateTitle.textContent = 'Your ZIP vault is empty';
        dom.emptyStateDesc.textContent =
          'Upload your first theme, plugin, or template .zip archive (up to 25 MB) to create archives/index.json on GitHub.';
        dom.emptyPrimaryActionBtn.textContent = 'Add First Archive';
      } else if (mode === 'code-sections') {
        dom.emptyStateTitle.textContent = 'No sections saved yet';
        dom.emptyStateDesc.textContent =
          'Add your first reusable UI section to store it under sections/index.json on GitHub.';
        dom.emptyPrimaryActionBtn.textContent = 'Add First Section';
      } else if (mode === 'code-pages') {
        dom.emptyStateTitle.textContent = 'No pages saved yet';
        dom.emptyStateDesc.textContent =
          'Add your first full-page template to store it under pages/index.json on GitHub.';
        dom.emptyPrimaryActionBtn.textContent = 'Add First Page';
      } else {
        dom.emptyStateTitle.textContent = 'Your code library is empty';
        dom.emptyStateDesc.textContent =
          'Add your first section or page to create its folder, type index, and v2 manifest on GitHub.';
        dom.emptyPrimaryActionBtn.textContent = 'Add First Item';
      }
      dom.emptyPrimaryActionBtn.hidden = false;
      dom.emptyResetFiltersBtn.hidden = true;
    } else if (totalInView === 0) {
      const label =
        state.activeView === 'archive'
          ? 'archives'
          : state.activeView === 'page'
            ? 'pages'
            : 'sections';
      dom.emptyStateTitle.textContent = `No ${label} saved yet`;
      dom.emptyStateDesc.textContent = `Add a new ${
        state.activeView === 'archive'
          ? 'ZIP Archive'
          : state.activeView === 'page'
            ? 'Page'
            : 'Section'
      } to store it under ${
        state.activeView === 'archive'
          ? 'archives/index.json'
          : state.activeView === 'page'
            ? 'pages/index.json'
            : 'sections/index.json'
      }.`;
      dom.emptyPrimaryActionBtn.textContent =
        state.activeView === 'archive'
          ? 'Add First Archive'
          : state.activeView === 'page'
            ? 'Add First Page'
            : 'Add First Section';
      dom.emptyPrimaryActionBtn.hidden = false;
      dom.emptyResetFiltersBtn.hidden = true;
    } else {
      dom.emptyStateTitle.textContent = isVault
        ? 'No matching archives found'
        : 'No matching items found';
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

  const visibleItems = filtered.slice(0, Math.max(state.pageSize, state.visibleCount));
  const fragment = document.createDocumentFragment();
  visibleItems.forEach((item) => {
    fragment.appendChild(buildItemCard(item));
  });
  dom.sectionsGrid.appendChild(fragment);
  updatePaginationFooter(visibleItems.length, filtered.length);
}

async function setActiveView(view) {
  if (view === 'trash') {
    openSettingsModal({ tab: 'recycle-bin' });
    return;
  }
  state.activeView = view;
  state.activeCategory = 'all';
  state.activeTag = null;
  resetPagination();
  try {
    sessionStorage.setItem(VIEW_STORAGE_KEY, view);
  } catch {
    // Ignore storage errors
  }
  closeMobileSidebar();
  renderAll();
  evaluateRecycleBinNotificationsAndGrace();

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
  resetPagination();
  closeMobileSidebar();
  renderAll();
}

function resetFilters() {
  state.searchQuery = '';
  state.activeCategory = 'all';
  state.activeTag = null;
  resetPagination();
  dom.searchInput.value = '';
  renderAll();
}

/* ============================================================================
   Modal Helpers & Mobile Sidebar
   ============================================================================ */

let activePreviewResizeCleanup = null;

function syncBodyScrollLock() {
  const anyOpen = Array.from(
    document.querySelectorAll('.modal-overlay, .lightbox-overlay')
  ).some((overlay) => !overlay.hidden);
  document.body.classList.toggle('modal-open', anyOpen);
}

function openModal(modalEl) {
  if (!modalEl) return;
  modalEl.hidden = false;
  modalEl.classList.add('is-open');
  syncBodyScrollLock();
}

function closeModal(modalEl, { deferScrollUnlock = false } = {}) {
  if (!modalEl) return;
  if (modalEl === dom.sectionFormModal) {
    if (sectionTagCombobox) {
      sectionTagCombobox.close();
    }
    clearSelectedImageAsset();
  }
  modalEl.hidden = true;
  modalEl.classList.remove('is-open');
  if (!deferScrollUnlock) {
    syncBodyScrollLock();
  }
}

/**
 * Centralized cleanup for all Detail / View modals (View Code + View ZIP Archive)
 * and their nested overlays (Image Zoom Lightbox, Fullscreen mode, Live Preview Blob URL,
 * and active preview resize drag listeners).
 */
function closeAllViewModals({ preserveScrollLock = false, skipReopenSettings = false } = {}) {
  if (typeof activePreviewResizeCleanup === 'function') {
    activePreviewResizeCleanup();
  }

  // Close nested full-size image lightbox if open
  if (dom.imageLightboxModal) {
    dom.imageLightboxModal.hidden = true;
    dom.imageLightboxModal.classList.remove('is-open');
  }
  if (dom.lightboxImage) {
    dom.lightboxImage.src = '';
  }

  // Revoke any temporary Live Preview Blob URL and clear preview errors/loaders
  cleanupLivePreview();

  // Reset fullscreen state & modal mode classes
  setViewerFullscreen(false);
  if (dom.viewerDialog) {
    dom.viewerDialog.classList.remove('is-preview-mode', 'is-archive-mode');
  }

  const shouldReopenSettingsTrash =
    !skipReopenSettings && Boolean(state.reopenSettingsTrashAfterViewer);
  state.reopenSettingsTrashAfterViewer = false;

  // Clear viewer item state
  state.viewingItemId = null;
  state.viewingItemIsTrash = false;
  state.viewerLoadedCode = null;
  state.viewerArchiveNotes = '';
  state.isLoadingArchiveNotes = false;

  // Close the shared View Code / View ZIP Archive modal
  if (dom.viewerModal) {
    dom.viewerModal.hidden = true;
    dom.viewerModal.classList.remove('is-open', 'is-viewer-fullscreen');
  }

  if (shouldReopenSettingsTrash) {
    openSettingsModal({ tab: 'recycle-bin' });
    return;
  }

  if (!preserveScrollLock) {
    syncBodyScrollLock();
  }
}

function closeAllModals() {
  if (sectionTagCombobox) {
    sectionTagCombobox.close();
  }
  state.reopenSettingsTrashAfterViewer = false;
  state.returnToEmergencyModalOnCancel = false;
  closeAllViewModals({ preserveScrollLock: true, skipReopenSettings: true });
  document.querySelectorAll('.modal-overlay, .lightbox-overlay').forEach((overlay) => {
    overlay.hidden = true;
    overlay.classList.remove('is-open');
  });
  syncBodyScrollLock();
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
   Multi-Repository Workspace Manager Modal (Add, Edit, PAT Reuse, Backup)
   ============================================================================ */

function updateReusePatVisibility() {
  if (!dom.reusePatBox || !dom.reusePatCheckbox || !dom.reusePatLabel) return;
  const ownerVal = dom.ghOwner.value.trim();
  const editingId = dom.editingWorkspaceId.value.trim() || null;
  const match = findSavedTokenForOwner(ownerVal, editingId);

  if (!match) {
    dom.reusePatBox.hidden = true;
    dom.reusePatCheckbox.checked = false;
    dom.ghToken.disabled = false;
    if (dom.ghTokenFieldWrap) dom.ghTokenFieldWrap.classList.remove('is-reused');
    return;
  }

  dom.reusePatBox.hidden = false;
  dom.reusePatLabel.textContent = `Reuse saved PAT from ${match.owner} (${match.name})`;

  // Auto-check for new workspaces if the user hasn't typed a separate PAT yet
  if (!editingId && !dom.ghToken.value.trim()) {
    dom.reusePatCheckbox.checked = true;
  }

  const reusing = dom.reusePatCheckbox.checked;
  dom.ghToken.disabled = reusing;
  if (dom.ghTokenFieldWrap) {
    dom.ghTokenFieldWrap.classList.toggle('is-reused', reusing);
  }
}

function getEffectiveFormToken() {
  if (dom.reusePatCheckbox && !dom.reusePatBox.hidden && dom.reusePatCheckbox.checked) {
    const editingId = dom.editingWorkspaceId.value.trim() || null;
    const match = findSavedTokenForOwner(dom.ghOwner.value.trim(), editingId);
    if (match?.token) {
      return match.token;
    }
  }
  return dom.ghToken.value.trim();
}

function renderWorkspaceManagerList() {
  if (!dom.workspaceManagerList) return;
  dom.workspaceManagerList.textContent = '';

  if (state.workspaces.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'wm-empty-list';
    empty.textContent = 'No workspaces saved yet. Fill out the form to connect your first GitHub repository.';
    dom.workspaceManagerList.appendChild(empty);
    return;
  }

  state.workspaces.forEach((ws) => {
    const isActive = ws.id === state.activeWorkspaceId;
    const isSelected = ws.id === state.editingWorkspaceId;
    const modeCfg = WORKSPACE_MODES[normalizeWorkspaceMode(ws.mode)];

    const row = document.createElement('div');
    row.className = `wm-list-item${isSelected ? ' is-selected' : ''}${isActive ? ' is-active-ws' : ''}`;
    row.setAttribute('role', 'listitem');

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'wm-list-item-btn';
    mainBtn.addEventListener('click', () => {
      loadWorkspaceIntoForm(ws.id);
    });

    const top = document.createElement('div');
    top.className = 'wm-list-item-top';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'wm-list-item-name';
    nameSpan.textContent = ws.name;
    top.appendChild(nameSpan);

    const badgeSpan = document.createElement('span');
    badgeSpan.className = `workspace-mode-badge is-mode-${modeCfg.key}`;
    badgeSpan.textContent = modeCfg.badgeLabel;
    top.appendChild(badgeSpan);

    const sub = document.createElement('div');
    sub.className = 'wm-list-item-repo';
    sub.textContent = `${ws.owner}/${ws.repo} · ${ws.branch}`;

    mainBtn.appendChild(top);
    mainBtn.appendChild(sub);
    row.appendChild(mainBtn);

    const actions = document.createElement('div');
    actions.className = 'wm-list-item-actions';

    if (isActive) {
      const activePill = document.createElement('span');
      activePill.className = 'wm-active-pill';
      activePill.textContent = 'Active';
      actions.appendChild(activePill);
    } else {
      const switchBtn = document.createElement('button');
      switchBtn.type = 'button';
      switchBtn.className = 'text-btn wm-switch-btn';
      switchBtn.textContent = 'Switch';
      switchBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        closeModal(dom.settingsModal);
        await switchWorkspace(ws.id);
      });
      actions.appendChild(switchBtn);
    }

    row.appendChild(actions);
    dom.workspaceManagerList.appendChild(row);
  });
}

function setTokenVisibility(visible) {
  const show = Boolean(visible);
  if (dom.ghToken) {
    dom.ghToken.type = show ? 'text' : 'password';
  }
  if (dom.toggleTokenVisibilityBtn) {
    const label = show ? 'Hide token' : 'Show token';
    dom.toggleTokenVisibilityBtn.setAttribute('aria-label', label);
    dom.toggleTokenVisibilityBtn.setAttribute('title', label);
    dom.toggleTokenVisibilityBtn.setAttribute('aria-pressed', String(show));
    const eyeOpen = dom.toggleTokenVisibilityBtn.querySelector('.icon-eye-open');
    const eyeClosed = dom.toggleTokenVisibilityBtn.querySelector('.icon-eye-closed');
    if (eyeOpen) eyeOpen.hidden = show;
    if (eyeClosed) eyeClosed.hidden = !show;
  }
}

async function refreshBrowserCacheStats() {
  if (!dom.cacheLocalStorageSize || !dom.cacheIndexedDbSize || !dom.cacheTotalSize) return;

  dom.cacheLocalStorageSize.textContent = 'Calculating...';
  dom.cacheIndexedDbSize.textContent = 'Calculating...';
  dom.cacheTotalSize.textContent = 'Calculating...';

  const localBytes = calculateLocalStorageCacheBytes();
  const idbStats = await idbGetAllImageStats();
  const totalBytes = localBytes + idbStats.bytes;

  dom.cacheLocalStorageSize.textContent = formatCacheBytes(localBytes);
  const thumbUnit = idbStats.count === 1 ? 'thumbnail' : 'thumbnails';
  dom.cacheIndexedDbSize.textContent = `${formatCacheBytes(idbStats.bytes)} · ${idbStats.count} ${thumbUnit}`;
  dom.cacheTotalSize.textContent = formatCacheBytes(totalBytes);
}

function openCacheConfirmModal(action) {
  if (!dom.cacheConfirmModal || !dom.cacheConfirmTitle || !dom.cacheConfirmMessage || !dom.confirmCacheActionBtn) {
    return;
  }
  state.pendingCacheAction = action;
  const isWipe = action === 'wipe-all';

  if (isWipe) {
    dom.cacheConfirmTitle.textContent = 'Wipe All Data & Sign Out';
    dom.cacheConfirmMessage.textContent =
      'This will permanently erase all saved GitHub workspaces, Personal Access Tokens (PATs), cached metadata, and IndexedDB thumbnails from this browser and return ShelfCode to the fresh setup screen. Your GitHub repositories are NOT affected.';
    dom.confirmCacheActionBtn.className = 'btn btn-danger';
    if (dom.confirmCacheActionLabel) dom.confirmCacheActionLabel.textContent = 'Wipe All & Sign Out';
  } else {
    dom.cacheConfirmTitle.textContent = 'Clear Browser Cache';
    dom.cacheConfirmMessage.textContent =
      'This will delete cached JSON metadata and IndexedDB preview thumbnails to free local disk space. All saved workspaces, PAT tokens, page size preference, and theme remain completely intact.';
    dom.confirmCacheActionBtn.className = 'btn btn-primary';
    if (dom.confirmCacheActionLabel) dom.confirmCacheActionLabel.textContent = 'Clear Cache Only';
  }

  openModal(dom.cacheConfirmModal);
}

async function handleConfirmCacheAction() {
  const action = state.pendingCacheAction;
  if (!action || state.isSaving) return;

  const spinner = dom.confirmCacheActionBtn?.querySelector('.btn-spinner');
  if (dom.confirmCacheActionBtn) dom.confirmCacheActionBtn.disabled = true;
  if (spinner) spinner.hidden = false;

  try {
    if (action === 'clear-cache') {
      clearAllLocalStorageMetadataCache();
      clearSessionCaches({ includeIndexedDB: false });
      await idbClearAllImages();
      state.repoSizeKB = null;

      closeModal(dom.cacheConfirmModal);
      state.pendingCacheAction = null;
      await refreshBrowserCacheStats();

      showToast(
        'Browser cache cleared',
        'Freed local metadata and thumbnail caches. Your workspaces and tokens are untouched.',
        'success'
      );

      if (hasRepoConfig()) {
        await loadLibrary({ force: true, silent: false });
        refreshBrowserCacheStats();
      }
    } else if (action === 'wipe-all') {
      clearAllLocalStorageMetadataCache();
      clearAllBinGraceStorage();
      clearSessionCaches({ includeIndexedDB: false });
      await idbClearAllImages();

      try {
        localStorage.removeItem(WORKSPACES_STORAGE_KEY);
        localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
        localStorage.removeItem(STORAGE_KEY);
        sessionStorage.removeItem(VIEW_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }

      state.workspaces = [];
      state.activeWorkspaceId = null;
      state.editingWorkspaceId = null;
      state.config = { owner: '', repo: '', branch: 'main', token: '' };
      state.repoSizeKB = null;
      state.activeView = 'all';
      state.activeCategory = 'all';
      state.activeTag = null;
      state.searchQuery = '';
      resetPagination();
      if (dom.searchInput) dom.searchInput.value = '';
      resetInMemoryLibraryState();
      hideErrorBanner();

      state.pendingCacheAction = null;
      closeAllModals();
      resetWorkspaceForm();
      renderAll();

      showToast(
        'Browser data wiped',
        'Removed all local workspaces, PAT tokens, and caches from this browser.',
        'info',
        5000
      );
    }
  } finally {
    if (dom.confirmCacheActionBtn) dom.confirmCacheActionBtn.disabled = false;
    if (spinner) spinner.hidden = true;
  }
}

function resetWorkspaceForm() {
  state.editingWorkspaceId = null;
  dom.editingWorkspaceId.value = '';
  dom.wmFormTitle.textContent = 'Add Workspace';
  dom.wmFormHint.textContent = 'Connect a public or private GitHub repository';
  dom.saveSettingsBtn.textContent = 'Save Workspace';
  dom.clearSettingsBtn.hidden = true;

  dom.wsName.value = '';
  dom.wsMode.value = 'code-both';
  dom.ghOwner.value = '';
  dom.ghRepo.value = '';
  dom.ghBranch.value = 'main';
  dom.ghToken.value = '';
  dom.ghToken.disabled = false;
  setTokenVisibility(false);
  if (dom.reusePatCheckbox) dom.reusePatCheckbox.checked = false;
  if (dom.reusePatBox) dom.reusePatBox.hidden = true;
  dom.connectionTestResult.hidden = true;

  renderWorkspaceManagerList();
}

function loadWorkspaceIntoForm(workspaceId) {
  const ws = state.workspaces.find((w) => w.id === workspaceId);
  if (!ws) {
    resetWorkspaceForm();
    return;
  }

  state.editingWorkspaceId = ws.id;
  dom.editingWorkspaceId.value = ws.id;
  dom.wmFormTitle.textContent = `Edit "${ws.name}"`;
  dom.wmFormHint.textContent = `${ws.owner}/${ws.repo} (${ws.branch})`;
  dom.saveSettingsBtn.textContent = 'Update Workspace';
  dom.clearSettingsBtn.hidden = false;

  dom.wsName.value = ws.name;
  dom.wsMode.value = normalizeWorkspaceMode(ws.mode);
  dom.ghOwner.value = ws.owner;
  dom.ghRepo.value = ws.repo;
  dom.ghBranch.value = ws.branch || 'main';
  dom.ghToken.value = ws.token || '';
  dom.ghToken.disabled = false;
  setTokenVisibility(false);
  if (dom.reusePatCheckbox) dom.reusePatCheckbox.checked = false;
  dom.connectionTestResult.hidden = true;

  updateReusePatVisibility();
  renderWorkspaceManagerList();
}

function switchSettingsTab(tabKey) {
  const validTab =
    tabKey === 'recycle-bin' || tabKey === 'storage' || tabKey === 'preferences'
      ? tabKey
      : 'workspaces';
  state.activeSettingsTab = validTab;

  const tabs = [
    { key: 'workspaces', btn: dom.settingsNavWorkspaces, panel: dom.settingsPanelWorkspaces },
    { key: 'recycle-bin', btn: dom.settingsNavRecycleBin, panel: dom.settingsPanelRecycleBin },
    { key: 'storage', btn: dom.settingsNavStorage, panel: dom.settingsPanelStorage },
    { key: 'preferences', btn: dom.settingsNavPreferences, panel: dom.settingsPanelPreferences },
  ];

  tabs.forEach(({ key, btn, panel }) => {
    const active = key === validTab;
    if (btn) {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    if (panel) {
      panel.hidden = !active;
    }
  });

  if (dom.settingsModalScroll) {
    dom.settingsModalScroll.scrollTop = 0;
  }

  if (validTab === 'recycle-bin') {
    renderSettingsRecycleBin();
    if (hasRepoConfig()) {
      ensureTrashIndexLoaded({ force: false, background: false })
        .then(() => {
          if (dom.settingsModal && !dom.settingsModal.hidden) {
            renderSettingsRecycleBin();
          }
        })
        .catch((err) => {
          showToast('Recycle Bin sync failed', err.message, 'error', 5000);
        });
    }
  } else if (validTab === 'storage') {
    renderRepoStorageMeter();
    renderSettingsSidebarBadges();
    refreshBrowserCacheStats();
  } else if (validTab === 'preferences') {
    syncPreferencesUI();
  } else if (validTab === 'workspaces') {
    updateSettingsWorkspacesSummary();
  }
}

function updateSettingsWorkspacesSummary() {
  if (!dom.settingsWorkspacesSummary) return;
  const activeWs = getActiveWorkspace();
  if (activeWs && hasRepoConfig()) {
    const modeCfg =
      WORKSPACE_MODES[normalizeWorkspaceMode(activeWs.mode)] || WORKSPACE_MODES['code-both'];
    dom.settingsWorkspacesSummary.textContent = `Active: ${activeWs.name} (${activeWs.owner}/${activeWs.repo} · ${activeWs.branch}) · ${modeCfg.label}`;
  } else {
    dom.settingsWorkspacesSummary.textContent =
      'Connect and switch between GitHub repositories across one or multiple accounts.';
  }
}

function openWorkspaceManagerModal({ mode = 'active', tab = 'workspaces' } = {}) {
  closeMobileSidebar();
  closeWorkspaceSwitcher();
  closeEmergencyTrashModal({ preserveScrollLock: true });
  closeAllViewModals({ preserveScrollLock: true, skipReopenSettings: true });

  if (mode === 'new' || state.workspaces.length === 0) {
    resetWorkspaceForm();
  } else {
    loadWorkspaceIntoForm(state.activeWorkspaceId || state.workspaces[0].id);
  }

  updateSettingsWorkspacesSummary();
  switchSettingsTab(tab);
  renderSettingsSidebarBadges();
  renderRepoStorageMeter();
  syncPreferencesUI();
  openModal(dom.settingsModal);
  refreshBrowserCacheStats();

  if (dom.settingsModalScroll) {
    dom.settingsModalScroll.scrollTop = 0;
  }

  if (tab === 'workspaces' && mode === 'new' && dom.wsName) {
    dom.wsName.focus();
  }
}

function openSettingsModal(options = {}) {
  const opts = options && typeof options === 'object' && !('target' in options) ? options : {};
  openWorkspaceManagerModal({
    mode: opts.mode || 'active',
    tab: opts.tab || 'workspaces',
  });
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
    token: getEffectiveFormToken(),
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
    const sizeNote = Number.isFinite(info.sizeKB)
      ? ` · Size: ${formatRepoSizeFromKB(info.sizeKB)}`
      : '';
    if (candidate.token && !info.canPush) {
      showConnectionTestFeedback(
        `Connected to ${info.fullName}${sizeNote}, but this token does not appear to have push access. Check "Contents: Read and write" permissions.`,
        'is-warning'
      );
    } else if (!candidate.token) {
      showConnectionTestFeedback(
        `Connected to public repo ${info.fullName} (branch "${candidate.branch}"${sizeNote}) in read-only mode. Add a PAT to save changes.`,
        'is-warning'
      );
    } else if (info.isEmptyRepo) {
      showConnectionTestFeedback(
        `Connected to empty repo ${info.fullName}. Branch "${candidate.branch}" and data.json will be created automatically when you add your first item.`,
        'is-success'
      );
    } else {
      showConnectionTestFeedback(
        `Connected to ${info.fullName} (branch "${candidate.branch}"${sizeNote}) with read & write access.`,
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

  const editingId = dom.editingWorkspaceId.value.trim() || null;
  const effectiveToken = getEffectiveFormToken();
  const repoCandidate = sanitizeRepoConfig({
    owner: dom.ghOwner.value,
    repo: dom.ghRepo.value,
    branch: dom.ghBranch.value,
    token: effectiveToken,
  });

  if (!repoCandidate.owner || !repoCandidate.repo) {
    showConnectionTestFeedback('GitHub Username and Repository Name are required.', 'is-error');
    return;
  }

  const wsName = dom.wsName.value.trim() || repoCandidate.repo;
  const wsMode = normalizeWorkspaceMode(dom.wsMode.value);

  const savedWs = sanitizeWorkspace({
    id: editingId || `ws_${generateId()}`,
    name: wsName,
    mode: wsMode,
    owner: repoCandidate.owner,
    repo: repoCandidate.repo,
    branch: repoCandidate.branch || 'main',
    token: repoCandidate.token,
  });

  const existingIdx = editingId
    ? state.workspaces.findIndex((ws) => ws.id === editingId)
    : -1;

  if (existingIdx >= 0) {
    state.workspaces[existingIdx] = savedWs;
  } else {
    state.workspaces.push(savedWs);
  }

  state.activeWorkspaceId = savedWs.id;
  syncActiveConfigFromWorkspace();
  saveWorkspacesToStorage();

  state.activeView = getDefaultViewForWorkspace();
  state.activeCategory = 'all';
  state.activeTag = null;
  state.searchQuery = '';
  resetPagination();
  if (dom.searchInput) dom.searchInput.value = '';
  try {
    sessionStorage.setItem(VIEW_STORAGE_KEY, state.activeView);
  } catch {
    // Ignore
  }

  resetInMemoryLibraryState();
  state.repoSizeKB = readCachedRepoSize(state.config);
  closeModal(dom.settingsModal);
  renderAll();

  showToast(
    existingIdx >= 0 ? 'Workspace updated' : 'Workspace added',
    `Switched to "${savedWs.name}" (${savedWs.owner}/${savedWs.repo}).`,
    'success'
  );
  await loadLibrary({ force: false, silent: false });
}

async function handleClearSettings() {
  const targetId = dom.editingWorkspaceId.value.trim();
  if (!targetId) return;

  const targetWs = state.workspaces.find((ws) => ws.id === targetId);
  if (!targetWs) return;

  const targetCfg = sanitizeRepoConfig(targetWs);
  clearRepoBrowserCache(targetCfg);
  clearBinGraceForRepo(targetCfg);
  await idbClearImagesForRepo(targetCfg);

  state.workspaces = state.workspaces.filter((ws) => ws.id !== targetId);

  const wasActive = state.activeWorkspaceId === targetId;
  if (wasActive) {
    state.activeWorkspaceId = state.workspaces[0]?.id || null;
  }

  syncActiveConfigFromWorkspace();
  saveWorkspacesToStorage();

  if (wasActive) {
    state.activeView = getDefaultViewForWorkspace();
    state.activeCategory = 'all';
    state.activeTag = null;
    state.searchQuery = '';
    resetPagination();
    if (dom.searchInput) dom.searchInput.value = '';
    resetInMemoryLibraryState();
    state.repoSizeKB = hasRepoConfig() ? readCachedRepoSize(state.config) : null;
  }

  if (state.workspaces.length > 0) {
    loadWorkspaceIntoForm(state.activeWorkspaceId || state.workspaces[0].id);
  } else {
    resetWorkspaceForm();
  }

  renderAll();
  refreshBrowserCacheStats();
  showToast(
    'Workspace deleted',
    `Removed "${targetWs.name}" and cleared its local cache.`,
    'info'
  );

  if (wasActive && hasRepoConfig()) {
    await loadLibrary({ force: false, silent: true });
  }
}

function handleExportWorkspaces() {
  if (state.workspaces.length === 0) {
    showToast('Nothing to export', 'Add at least one workspace before exporting a backup.', 'warning');
    return;
  }

  const includeTokens = Boolean(dom.exportIncludeTokensCheckbox?.checked);
  const payload = {
    app: 'ShelfCode',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    includesTokens: includeTokens,
    activeWorkspaceId: state.activeWorkspaceId,
    workspaces: state.workspaces.map((ws) => ({
      id: ws.id,
      name: ws.name,
      mode: normalizeWorkspaceMode(ws.mode),
      owner: ws.owner,
      repo: ws.repo,
      branch: ws.branch || 'main',
      token: includeTokens ? ws.token || '' : '',
    })),
  };

  const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.download = `shelfcode-workspaces-${dateStamp}.json`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);

  showToast(
    'Backup exported',
    includeTokens
      ? `Exported ${state.workspaces.length} workspace(s) including PAT tokens.`
      : `Exported ${state.workspaces.length} workspace(s) safely without PAT tokens.`,
    'success',
    3600
  );
}

async function handleImportWorkspacesFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const rawList = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.workspaces)
        ? parsed.workspaces
        : null;

    if (!rawList || rawList.length === 0) {
      throw new Error('Backup JSON does not contain a valid workspaces array.');
    }

    const validIncoming = rawList
      .map(sanitizeWorkspace)
      .filter((ws) => Boolean(ws.owner && ws.repo));

    if (validIncoming.length === 0) {
      throw new Error('No valid workspaces with owner and repository were found in the file.');
    }

    let added = 0;
    let updated = 0;

    validIncoming.forEach((incoming) => {
      const matchIdx = state.workspaces.findIndex(
        (existing) =>
          existing.id === incoming.id ||
          (existing.owner.toLowerCase() === incoming.owner.toLowerCase() &&
            existing.repo.toLowerCase() === incoming.repo.toLowerCase() &&
            existing.branch === incoming.branch &&
            existing.mode === incoming.mode)
      );

      if (matchIdx >= 0) {
        const existing = state.workspaces[matchIdx];
        state.workspaces[matchIdx] = {
          ...existing,
          name: incoming.name || existing.name,
          mode: incoming.mode || existing.mode,
          owner: incoming.owner,
          repo: incoming.repo,
          branch: incoming.branch || existing.branch,
          // Preserve existing local PAT if the imported backup omitted tokens
          token: incoming.token || existing.token || '',
        };
        updated += 1;
      } else {
        state.workspaces.push(incoming);
        added += 1;
      }
    });

    if (!state.activeWorkspaceId && state.workspaces.length > 0) {
      state.activeWorkspaceId = state.workspaces[0].id;
    }

    syncActiveConfigFromWorkspace();
    saveWorkspacesToStorage();
    resetPagination();
    renderWorkspaceManagerList();
    renderAll();

    if (state.activeWorkspaceId) {
      loadWorkspaceIntoForm(state.activeWorkspaceId);
    }

    showToast(
      'Workspaces imported',
      `Added ${added} and updated ${updated} workspace(s).`,
      'success',
      4000
    );

    if (hasRepoConfig()) {
      await loadLibrary({ force: false, silent: true });
    }
  } catch (err) {
    showToast('Import failed', err.message || 'Could not parse workspace backup JSON.', 'error', 5500);
  } finally {
    if (dom.importWorkspacesInput) {
      dom.importWorkspacesInput.value = '';
    }
  }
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

/* ============================================================================
   Reusable Tag Chip + Live Autocomplete Combobox (Zero Dependencies)
   ============================================================================ */

let sectionTagCombobox = null;

function getWorkspaceTagCountsMap() {
  const loadedItems = getAllLoadedItems();
  const map = new Map();

  loadedItems.forEach((item) => {
    if (!Array.isArray(item.tags)) return;
    const seenInItem = new Set();
    item.tags.forEach((rawTag) => {
      const cleaned = sanitizeSingleTag(rawTag);
      if (!cleaned) return;
      const lower = cleaned.toLowerCase();
      if (seenInItem.has(lower)) return;
      seenInItem.add(lower);

      const entry = map.get(lower);
      if (entry) {
        entry.count += 1;
        const variantCount = (entry.variants.get(cleaned) || 0) + 1;
        entry.variants.set(cleaned, variantCount);
        if (variantCount > entry.topVariantCount) {
          entry.topVariantCount = variantCount;
          entry.tag = cleaned;
        }
      } else {
        const variants = new Map([[cleaned, 1]]);
        map.set(lower, {
          tag: cleaned,
          lower,
          count: 1,
          variants,
          topVariantCount: 1,
        });
      }
    });
  });

  return map;
}

class TagCombobox {
  constructor({
    rootEl,
    controlEl,
    chipsEl,
    inputEl,
    menuEl,
    getWorkspaceTagMap,
    onChange = null,
  }) {
    this.rootEl = rootEl;
    this.controlEl = controlEl;
    this.chipsEl = chipsEl;
    this.inputEl = inputEl;
    this.menuEl = menuEl;
    this.getWorkspaceTagMap = getWorkspaceTagMap;
    this.onChange = onChange;

    this.selectedTags = [];
    this.isOpen = false;
    this.highlightedIndex = -1;
    this.renderedOptions = [];
    this.basePlaceholder = inputEl?.placeholder || 'Add or search tags...';
    this.instanceId = `tag-opt-${Math.random().toString(36).slice(2, 8)}`;

    this._handleDocumentPointerDown = this._handleDocumentPointerDown.bind(this);
    this._bindEvents();
    this._renderChips();
  }

  _bindEvents() {
    if (!this.rootEl || !this.controlEl || !this.inputEl || !this.menuEl) return;

    // Clicking anywhere inside the combobox box focuses the input and opens suggestions
    this.controlEl.addEventListener('click', (e) => {
      if (e.target.closest('.tag-chip-remove')) return;
      this.inputEl.focus();
      this.open();
    });

    this.inputEl.addEventListener('focus', () => {
      this.open();
    });

    this.inputEl.addEventListener('input', () => {
      if (!this.isOpen) {
        this.open();
      } else {
        this._renderDropdown({ resetHighlight: true });
      }
    });

    this.inputEl.addEventListener('keydown', (e) => this._handleKeyDown(e));
    this.inputEl.addEventListener('paste', (e) => this._handlePaste(e));

    // Prevent input blur when interacting with dropdown options
    this.menuEl.addEventListener('mousedown', (e) => {
      e.preventDefault();
    });

    this.menuEl.addEventListener('click', (e) => {
      const optEl = e.target.closest('.tag-combobox-option');
      if (!optEl) return;
      const idx = Number(optEl.dataset.optionIndex);
      if (Number.isInteger(idx) && idx >= 0 && idx < this.renderedOptions.length) {
        this._activateOption(this.renderedOptions[idx]);
      }
    });

    this.menuEl.addEventListener('mousemove', (e) => {
      const optEl = e.target.closest('.tag-combobox-option');
      if (!optEl) return;
      const idx = Number(optEl.dataset.optionIndex);
      if (Number.isInteger(idx) && idx !== this.highlightedIndex) {
        this._setHighlightedIndex(idx, { scrollIntoView: false });
      }
    });

    document.addEventListener('pointerdown', this._handleDocumentPointerDown);
  }

  _handleDocumentPointerDown(e) {
    if (!this.isOpen) return;
    if (!this.rootEl.contains(e.target)) {
      this.close();
    }
  }

  _getCanonicalWorkspaceMap() {
    return typeof this.getWorkspaceTagMap === 'function' ? this.getWorkspaceTagMap() : new Map();
  }

  _resolveCanonicalTag(rawTag, workspaceMap = null) {
    const cleaned = sanitizeSingleTag(rawTag);
    if (!cleaned) return '';
    const map = workspaceMap || this._getCanonicalWorkspaceMap();
    const existing = map.get(cleaned.toLowerCase());
    return existing ? existing.tag : cleaned;
  }

  _hasSelectedLower(lower) {
    return this.selectedTags.some((t) => t.toLowerCase() === lower);
  }

  getTags() {
    return [...this.selectedTags];
  }

  setTags(tags) {
    const workspaceMap = this._getCanonicalWorkspaceMap();
    const next = [];
    const seenLower = new Set();
    const source = Array.isArray(tags) ? tags : parseTagsInput(tags);

    source.forEach((rawTag) => {
      const canonical = this._resolveCanonicalTag(rawTag, workspaceMap);
      if (!canonical) return;
      const lower = canonical.toLowerCase();
      if (!seenLower.has(lower)) {
        seenLower.add(lower);
        next.push(canonical);
      }
    });

    this.selectedTags = next;
    this._renderChips();
    if (this.isOpen) {
      this._renderDropdown({ resetHighlight: true });
    }
  }

  setPlaceholder(text) {
    this.basePlaceholder = String(text || 'Add or search tags...');
    this._updateInputPlaceholder();
  }

  clearInput() {
    if (this.inputEl) {
      this.inputEl.value = '';
    }
  }

  addTag(rawTag, { workspaceMap = null, silent = false } = {}) {
    const canonical = this._resolveCanonicalTag(rawTag, workspaceMap);
    if (!canonical) return false;
    const lower = canonical.toLowerCase();
    if (this._hasSelectedLower(lower)) return false;

    this.selectedTags.push(canonical);
    if (!silent) {
      this._renderChips();
      if (typeof this.onChange === 'function') this.onChange(this.getTags());
    }
    return true;
  }

  addTagsFromString(rawText) {
    const parts = String(rawText || '').split(/[,\r\n]+/);
    const workspaceMap = this._getCanonicalWorkspaceMap();
    let changed = false;

    parts.forEach((part) => {
      if (this.addTag(part, { workspaceMap, silent: true })) {
        changed = true;
      }
    });

    if (changed) {
      this._renderChips();
      if (typeof this.onChange === 'function') this.onChange(this.getTags());
    }
    return changed;
  }

  removeTag(tagToRemove) {
    const targetLower = String(tagToRemove || '').toLowerCase();
    const idx = this.selectedTags.findIndex((t) => t.toLowerCase() === targetLower);
    if (idx === -1) return false;

    this.selectedTags.splice(idx, 1);
    this._renderChips();
    if (typeof this.onChange === 'function') this.onChange(this.getTags());
    if (this.isOpen) {
      this._renderDropdown({ resetHighlight: false });
    }
    return true;
  }

  toggleTag(tag) {
    const workspaceMap = this._getCanonicalWorkspaceMap();
    const canonical = this._resolveCanonicalTag(tag, workspaceMap);
    if (!canonical) return;

    if (this._hasSelectedLower(canonical.toLowerCase())) {
      this.removeTag(canonical);
    } else {
      this.addTag(canonical, { workspaceMap });
    }
  }

  commitPendingInput() {
    if (!this.inputEl) return false;
    const pending = this.inputEl.value;
    if (!pending || !pending.trim()) {
      this.inputEl.value = '';
      return false;
    }
    const added = this.addTagsFromString(pending);
    this.inputEl.value = '';
    if (this.isOpen) {
      this._renderDropdown({ resetHighlight: true });
    }
    return added;
  }

  isDropdownOpen() {
    return this.isOpen;
  }

  open() {
    if (!this.rootEl || !this.menuEl || !this.inputEl) return;
    this.isOpen = true;
    this.rootEl.classList.add('is-open');
    this.menuEl.hidden = false;
    this.inputEl.setAttribute('aria-expanded', 'true');
    this._renderDropdown({ resetHighlight: true });
  }

  close() {
    if (!this.rootEl || !this.menuEl || !this.inputEl) return;
    this.isOpen = false;
    this.highlightedIndex = -1;
    this.rootEl.classList.remove('is-open');
    this.menuEl.hidden = true;
    this.inputEl.setAttribute('aria-expanded', 'false');
    this.inputEl.setAttribute('aria-activedescendant', '');
  }

  _updateInputPlaceholder() {
    if (!this.inputEl) return;
    this.inputEl.placeholder =
      this.selectedTags.length > 0 ? 'Add another tag...' : this.basePlaceholder;
  }

  _renderChips() {
    if (!this.chipsEl) return;
    this.chipsEl.textContent = '';

    this.selectedTags.forEach((tag) => {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';
      chip.dataset.tag = tag;

      const label = document.createElement('span');
      label.className = 'tag-chip-label';
      label.textContent = tag;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'tag-chip-remove';
      removeBtn.setAttribute('aria-label', `Remove tag ${tag}`);
      removeBtn.title = `Remove "${tag}"`;
      removeBtn.textContent = '×';
      removeBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });
      removeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.removeTag(tag);
        this.inputEl?.focus();
      });

      chip.appendChild(label);
      chip.appendChild(removeBtn);
      this.chipsEl.appendChild(chip);
    });

    this._updateInputPlaceholder();
  }

  _buildDropdownModel() {
    const workspaceMap = this._getCanonicalWorkspaceMap();
    const rawQuery = this.inputEl?.value || '';
    const sanitizedQuery = sanitizeSingleTag(rawQuery);
    const searchLower = sanitizedQuery.toLowerCase() || rawQuery.trim().toLowerCase();

    // Merge workspace tags with any currently selected unsaved tags
    const allEntries = new Map();
    workspaceMap.forEach((entry, lower) => {
      allEntries.set(lower, {
        tag: entry.tag,
        lower,
        count: entry.count,
        selected: this._hasSelectedLower(lower),
      });
    });

    this.selectedTags.forEach((tag) => {
      const lower = tag.toLowerCase();
      if (!allEntries.has(lower)) {
        allEntries.set(lower, {
          tag,
          lower,
          count: 0,
          selected: true,
        });
      }
    });

    let matched = Array.from(allEntries.values());
    if (searchLower) {
      matched = matched.filter((entry) => entry.lower.includes(searchLower));
      matched.sort((a, b) => {
        const aStarts = a.lower.startsWith(searchLower) ? 0 : 1;
        const bStarts = b.lower.startsWith(searchLower) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        if (b.count !== a.count) return b.count - a.count;
        return a.tag.localeCompare(b.tag, undefined, { sensitivity: 'base' });
      });
    } else {
      matched.sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.tag.localeCompare(b.tag, undefined, { sensitivity: 'base' });
      });
    }

    const sanitizedLower = sanitizedQuery.toLowerCase();
    const exactExists =
      Boolean(sanitizedLower) &&
      (workspaceMap.has(sanitizedLower) || this._hasSelectedLower(sanitizedLower));
    const canCreate = Boolean(sanitizedQuery) && !exactExists;

    return {
      rawQuery,
      sanitizedQuery,
      searchLower,
      matched,
      canCreate,
    };
  }

  _createCheckIconSvg() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const polyline = document.createElementNS(svgNS, 'polyline');
    polyline.setAttribute('points', '20 6 9 17 4 12');
    svg.appendChild(polyline);
    return svg;
  }

  _createPlusIconSvg() {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', '14');
    svg.setAttribute('height', '14');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const line1 = document.createElementNS(svgNS, 'line');
    line1.setAttribute('x1', '12');
    line1.setAttribute('y1', '5');
    line1.setAttribute('x2', '12');
    line1.setAttribute('y2', '19');
    const line2 = document.createElementNS(svgNS, 'line');
    line2.setAttribute('x1', '5');
    line2.setAttribute('y1', '12');
    line2.setAttribute('x2', '19');
    line2.setAttribute('y2', '12');
    svg.appendChild(line1);
    svg.appendChild(line2);
    return svg;
  }

  _renderDropdown({ resetHighlight = true } = {}) {
    if (!this.menuEl) return;
    const { sanitizedQuery, searchLower, matched, canCreate } = this._buildDropdownModel();

    this.menuEl.textContent = '';
    this.renderedOptions = [];

    if (matched.length > 0) {
      const header = document.createElement('div');
      header.className = 'tag-combobox-section-label';
      header.textContent = searchLower ? 'Matching workspace tags' : 'Popular workspace tags';
      this.menuEl.appendChild(header);

      matched.forEach((entry) => {
        const optionIndex = this.renderedOptions.length;
        const optId = `${this.instanceId}-${optionIndex}`;
        this.renderedOptions.push({
          kind: 'existing',
          tag: entry.tag,
          selected: entry.selected,
          id: optId,
        });

        const optionBtn = document.createElement('div');
        optionBtn.id = optId;
        optionBtn.className = `tag-combobox-option${entry.selected ? ' is-selected' : ''}`;
        optionBtn.setAttribute('role', 'option');
        optionBtn.setAttribute('aria-selected', String(entry.selected));
        optionBtn.dataset.optionIndex = String(optionIndex);

        const main = document.createElement('span');
        main.className = 'tag-option-main';

        const checkSpan = document.createElement('span');
        checkSpan.className = 'tag-option-check';
        checkSpan.appendChild(this._createCheckIconSvg());

        const labelSpan = document.createElement('span');
        labelSpan.className = 'tag-option-label';
        labelSpan.textContent = entry.tag;

        main.appendChild(checkSpan);
        main.appendChild(labelSpan);
        optionBtn.appendChild(main);

        const countSpan = document.createElement('span');
        countSpan.className = 'tag-option-count';
        if (entry.count > 0) {
          countSpan.textContent = `(${entry.count})`;
          countSpan.title = `Used on ${entry.count} ${entry.count === 1 ? 'item' : 'items'}`;
        } else {
          countSpan.textContent = 'new';
          countSpan.title = 'Added in this form';
        }
        optionBtn.appendChild(countSpan);

        this.menuEl.appendChild(optionBtn);
      });
    }

    if (canCreate) {
      if (matched.length > 0) {
        const divider = document.createElement('div');
        divider.className = 'tag-combobox-divider';
        divider.setAttribute('role', 'separator');
        this.menuEl.appendChild(divider);
      }

      const optionIndex = this.renderedOptions.length;
      const optId = `${this.instanceId}-${optionIndex}`;
      this.renderedOptions.push({
        kind: 'create',
        tag: sanitizedQuery,
        selected: false,
        id: optId,
      });

      const createRow = document.createElement('div');
      createRow.id = optId;
      createRow.className = 'tag-combobox-option tag-combobox-create';
      createRow.setAttribute('role', 'option');
      createRow.setAttribute('aria-selected', 'false');
      createRow.dataset.optionIndex = String(optionIndex);

      const main = document.createElement('span');
      main.className = 'tag-option-main';

      const iconWrap = document.createElement('span');
      iconWrap.className = 'tag-create-icon';
      iconWrap.appendChild(this._createPlusIconSvg());

      const textWrap = document.createElement('span');
      textWrap.className = 'tag-option-label';
      textWrap.appendChild(document.createTextNode('Create: "'));
      const quoteSpan = document.createElement('span');
      quoteSpan.className = 'tag-create-quote';
      quoteSpan.textContent = sanitizedQuery;
      textWrap.appendChild(quoteSpan);
      textWrap.appendChild(document.createTextNode('"'));

      main.appendChild(iconWrap);
      main.appendChild(textWrap);
      createRow.appendChild(main);

      const badge = document.createElement('span');
      badge.className = 'tag-create-badge';
      badge.textContent = 'New tag';
      createRow.appendChild(badge);

      this.menuEl.appendChild(createRow);
    }

    if (this.renderedOptions.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'tag-combobox-empty';
      empty.textContent = searchLower
        ? 'No matching tags found.'
        : 'No existing workspace tags yet — type to create your first tag.';
      this.menuEl.appendChild(empty);
      this.highlightedIndex = -1;
      this.inputEl?.setAttribute('aria-activedescendant', '');
      return;
    }

    if (resetHighlight) {
      // Auto-highlight the first match when typing so pressing Enter selects it smoothly
      const nextIdx = searchLower ? 0 : -1;
      this._setHighlightedIndex(nextIdx, { scrollIntoView: false });
    } else {
      const clamped = Math.min(this.highlightedIndex, this.renderedOptions.length - 1);
      this._setHighlightedIndex(clamped, { scrollIntoView: false });
    }
  }

  _setHighlightedIndex(index, { scrollIntoView = true } = {}) {
    const prevEl = this.menuEl?.querySelector('.tag-combobox-option.is-highlighted');
    if (prevEl) prevEl.classList.remove('is-highlighted');

    if (index < 0 || index >= this.renderedOptions.length) {
      this.highlightedIndex = -1;
      this.inputEl?.setAttribute('aria-activedescendant', '');
      return;
    }

    this.highlightedIndex = index;
    const nextEl = this.menuEl?.querySelector(
      `.tag-combobox-option[data-option-index="${index}"]`
    );
    if (nextEl) {
      nextEl.classList.add('is-highlighted');
      this.inputEl?.setAttribute('aria-activedescendant', nextEl.id || '');
      if (scrollIntoView) {
        nextEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  _activateOption(option) {
    if (!option) return;

    if (option.kind === 'create') {
      this.addTag(option.tag);
      this.clearInput();
    } else if (option.selected) {
      this.removeTag(option.tag);
      this.clearInput();
    } else {
      this.addTag(option.tag);
      this.clearInput();
    }

    this.inputEl?.focus();
    this._renderDropdown({ resetHighlight: true });
  }

  _handleKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!this.isOpen) {
        this.open();
      }
      if (this.renderedOptions.length > 0) {
        const nextIdx =
          this.highlightedIndex < 0
            ? 0
            : (this.highlightedIndex + 1) % this.renderedOptions.length;
        this._setHighlightedIndex(nextIdx, { scrollIntoView: true });
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!this.isOpen) {
        this.open();
      }
      if (this.renderedOptions.length > 0) {
        const nextIdx =
          this.highlightedIndex <= 0
            ? this.renderedOptions.length - 1
            : this.highlightedIndex - 1;
        this._setHighlightedIndex(nextIdx, { scrollIntoView: true });
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (
        this.isOpen &&
        this.highlightedIndex >= 0 &&
        this.renderedOptions[this.highlightedIndex]
      ) {
        this._activateOption(this.renderedOptions[this.highlightedIndex]);
      } else if (this.inputEl.value.trim()) {
        this.addTagsFromString(this.inputEl.value);
        this.clearInput();
        if (this.isOpen) {
          this._renderDropdown({ resetHighlight: true });
        }
      }
      return;
    }

    if (e.key === ',') {
      e.preventDefault();
      if (this.inputEl.value.trim()) {
        this.addTagsFromString(this.inputEl.value);
        this.clearInput();
        if (this.isOpen) {
          this._renderDropdown({ resetHighlight: true });
        }
      }
      return;
    }

    if (e.key === 'Backspace') {
      if (this.inputEl.value === '' && this.selectedTags.length > 0) {
        e.preventDefault();
        this.selectedTags.pop();
        this._renderChips();
        if (typeof this.onChange === 'function') this.onChange(this.getTags());
        if (this.isOpen) {
          this._renderDropdown({ resetHighlight: false });
        }
      }
      return;
    }

    if (e.key === 'Escape') {
      if (this.isOpen) {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      }
      return;
    }

    if (e.key === 'Tab') {
      if (this.isOpen) {
        this.close();
      }
    }
  }

  _handlePaste(e) {
    // Allow Ctrl+V image screenshot paste to bubble up to handleFormModalPaste uninterrupted
    const items = Array.from(e.clipboardData?.items || []);
    const hasImageFile = items.some(
      (item) => item.kind === 'file' && item.type && item.type.startsWith('image/')
    );
    if (hasImageFile) return;

    const pastedText = e.clipboardData?.getData('text/plain') || '';
    if (!pastedText) return;

    // Split multi-tag pastes (comma or newline separated) directly into sanitized chips
    if (/[,\r\n]/.test(pastedText)) {
      e.preventDefault();
      const combined = this.inputEl.value
        ? `${this.inputEl.value},${pastedText}`
        : pastedText;
      this.addTagsFromString(combined);
      this.clearInput();
      if (this.isOpen) {
        this._renderDropdown({ resetHighlight: true });
      }
    }
  }
}

function initSectionTagCombobox() {
  if (!dom.tagCombobox || !dom.tagComboboxControl || !dom.tagChipsList || !dom.sectionTags || !dom.tagComboboxMenu) {
    return;
  }
  sectionTagCombobox = new TagCombobox({
    rootEl: dom.tagCombobox,
    controlEl: dom.tagComboboxControl,
    chipsEl: dom.tagChipsList,
    inputEl: dom.sectionTags,
    menuEl: dom.tagComboboxMenu,
    getWorkspaceTagMap: getWorkspaceTagCountsMap,
  });
}

function applyFormLayoutForType(type, isEditing = false) {
  const isArchive = type === 'archive';
  const mode = getActiveWorkspaceMode();
  const isLocked = isArchive || mode !== 'code-both';

  if (dom.itemTypeSegmentedControl) {
    dom.itemTypeSegmentedControl.hidden = isLocked;
  }
  if (dom.lockedTypeBadgeWrap && dom.lockedTypeBadge) {
    dom.lockedTypeBadgeWrap.hidden = !isLocked;
    if (isArchive) {
      dom.lockedTypeBadge.className = 'item-badge item-badge-archive';
      dom.lockedTypeBadge.textContent = 'ZIP Archive';
    } else if (type === 'page') {
      dom.lockedTypeBadge.className = 'item-badge item-badge-page';
      dom.lockedTypeBadge.textContent = 'Page';
    } else {
      dom.lockedTypeBadge.className = 'item-badge item-badge-section';
      dom.lockedTypeBadge.textContent = 'Section';
    }
  }

  if (dom.archiveMetaFields) dom.archiveMetaFields.hidden = !isArchive;
  if (dom.zipUploadSection) dom.zipUploadSection.hidden = !isArchive;
  if (dom.archiveZipRequiredMark) {
    dom.archiveZipRequiredMark.hidden = isEditing;
  }

  if (dom.codeFieldHtml) dom.codeFieldHtml.hidden = isArchive;
  if (dom.codeFieldCss) dom.codeFieldCss.hidden = isArchive;
  if (dom.codeFieldJs) dom.codeFieldJs.hidden = isArchive;
  if (dom.codeEditorsGrid) {
    dom.codeEditorsGrid.classList.toggle('is-archive-mode', isArchive);
  }

  if (dom.sectionOtherLabel) {
    dom.sectionOtherLabel.textContent = '';
    dom.sectionOtherLabel.appendChild(
      document.createTextNode(isArchive ? 'Notes / Changelog ' : 'Other Code / Notes ')
    );
    const hint = document.createElement('span');
    hint.className = 'file-hint';
    hint.textContent = 'notes.txt';
    dom.sectionOtherLabel.appendChild(hint);
  }

  if (dom.sectionOther) {
    dom.sectionOther.placeholder = isArchive
      ? 'Version changelog, license key instructions, install notes, or credits...'
      : 'JSON config, PHP snippet, Blogger XML, or usage notes...';
  }
  if (dom.sectionTitle) {
    dom.sectionTitle.placeholder = isArchive
      ? 'e.g. Agency Pro WordPress Theme'
      : 'e.g. Dark SaaS Hero Banner';
  }
  const tagPlaceholder = isArchive
    ? 'Add or search tags (e.g. wordpress, dark, portfolio)...'
    : 'Add or search tags (e.g. hero, dark, responsive)...';
  if (sectionTagCombobox) {
    sectionTagCombobox.setPlaceholder(tagPlaceholder);
  } else if (dom.sectionTags) {
    dom.sectionTags.placeholder = tagPlaceholder;
  }
}

function setFormItemType(type, preserveCategory = false) {
  const nextType = normalizeTypeKey(type);
  state.formType = nextType;

  const isPage = nextType === 'page';
  dom.typeToggleSection.classList.toggle('is-active', !isPage);
  dom.typeToggleSection.setAttribute('aria-pressed', String(!isPage));
  dom.typeTogglePage.classList.toggle('is-active', isPage);
  dom.typeTogglePage.setAttribute('aria-pressed', String(isPage));

  const isEditing = Boolean(dom.editingSectionId?.value?.trim());
  applyFormLayoutForType(nextType, isEditing);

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
  const activePeers = state.itemsByType[state.formType] || [];
  const peerItems = [...activePeers, ...(state.trashItems || [])];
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

function clearSelectedImageAsset({ preserveRawSource = false } = {}) {
  if (state.selectedImageAsset?.objectUrl) {
    URL.revokeObjectURL(state.selectedImageAsset.objectUrl);
  }
  state.selectedImageAsset = null;
  state.selectedImageFile = null;
  if (!preserveRawSource) {
    state.rawSelectedImageFile = null;
    state.imageProcessSeq += 1;
    if (dom.imagePreviewModeRow) {
      dom.imagePreviewModeRow.hidden = true;
    }
    if (dom.imagePreviewProcessing) {
      dom.imagePreviewProcessing.hidden = true;
    }
  }
}

function syncImagePreviewModePills(activeMode, { processing = false } = {}) {
  if (!dom.imagePreviewModeGroup) return;
  dom.imagePreviewModeGroup.querySelectorAll('[data-preview-img-mode]').forEach((btn) => {
    const active = btn.getAttribute('data-preview-img-mode') === activeMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.disabled = Boolean(processing);
  });
  if (dom.imagePreviewProcessing) {
    dom.imagePreviewProcessing.hidden = !processing;
  }
}

function resetImagePickerState() {
  clearSelectedImageAsset();
  state.isCompressingImage = false;
  state.selectedImageMode = (state.imageCompressionPrefs || ImageCompressionEngine.loadPrefs()).mode;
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
  if (dom.imagePreviewModeRow) {
    dom.imagePreviewModeRow.hidden = true;
  }
  if (dom.imagePreviewProcessing) {
    dom.imagePreviewProcessing.hidden = true;
  }
  dom.imageDropzone.classList.remove('is-pasted');
  dom.uploadDropzoneLabel.textContent = DEFAULT_UPLOAD_DROPZONE_TEXT;
}

function showImagePreview(src, label, subtitle = '', { showModeSwitcher = false, mode = null } = {}) {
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
  if (dom.imagePreviewModeRow) {
    dom.imagePreviewModeRow.hidden = !showModeSwitcher;
  }
  if (showModeSwitcher && mode) {
    syncImagePreviewModePills(mode, { processing: false });
  }
  dom.imagePreviewBox.hidden = false;
}

async function processRawSelectedImage(
  rawFile,
  { overrideMode = null, source = 'picker', isModeSwitch = false } = {}
) {
  if (!rawFile) return;
  const prefs = state.imageCompressionPrefs || ImageCompressionEngine.loadPrefs();
  const targetMode = overrideMode || prefs.mode;
  const seq = ++state.imageProcessSeq;

  state.isCompressingImage = true;
  state.selectedImageMode = targetMode;

  if (isModeSwitch && dom.imagePreviewModeRow && !dom.imagePreviewModeRow.hidden) {
    syncImagePreviewModePills(targetMode, { processing: true });
  } else {
    dom.uploadDropzoneLabel.textContent =
      targetMode === 'original'
        ? 'Preparing original preview image...'
        : targetMode === 'smart'
          ? 'Optimizing preview image (Smart Custom)...'
          : 'Compressing preview image to WebP...';
  }

  try {
    const result = await ImageCompressionEngine.processImage(rawFile, targetMode, prefs);
    if (seq !== state.imageProcessSeq || !state.rawSelectedImageFile) return;

    clearSelectedImageAsset({ preserveRawSource: true });

    const objectUrl = URL.createObjectURL(result.blob);
    state.selectedImageAsset = {
      ...result,
      mime: result.mimeType,
      compressedSize: result.finalSize,
      objectUrl,
    };
    state.selectedImageFile = result.blob;
    state.removeExistingImage = false;

    const primaryLabel = `${result.filename} · ${formatFileSize(result.finalSize)}`;
    const dimPart =
      result.width && result.height ? `${result.width}×${result.height} px` : '';
    const subtitle = [dimPart, result.statusNote].filter(Boolean).join(' · ');

    showImagePreview(objectUrl, primaryLabel, subtitle, {
      showModeSwitcher: true,
      mode: result.modeUsed,
    });

    dom.uploadDropzoneLabel.textContent =
      source === 'paste' && !isModeSwitch
        ? `Pasted image ready: ${primaryLabel}`
        : `Ready to upload: ${primaryLabel}`;

    if (source === 'paste' && !isModeSwitch) {
      dom.imageDropzone.classList.add('is-pasted');
      window.setTimeout(() => {
        dom.imageDropzone.classList.remove('is-pasted');
      }, 1200);
      showToast('Screenshot pasted', `Attached as ${primaryLabel}.`, 'success', 2600);
    }
  } catch (err) {
    if (seq !== state.imageProcessSeq) return;
    showToast('Image processing failed', err.message || 'Could not process image.', 'error');
    if (!isModeSwitch) {
      dom.uploadDropzoneLabel.textContent = DEFAULT_UPLOAD_DROPZONE_TEXT;
    } else {
      syncImagePreviewModePills(state.selectedImageMode, { processing: false });
    }
  } finally {
    if (seq === state.imageProcessSeq) {
      state.isCompressingImage = false;
      if (dom.imagePreviewModeRow && !dom.imagePreviewModeRow.hidden) {
        syncImagePreviewModePills(state.selectedImageMode, { processing: false });
      }
    }
  }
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

  state.rawSelectedImageFile = file;
  const prefs = state.imageCompressionPrefs || ImageCompressionEngine.loadPrefs();
  await processRawSelectedImage(file, {
    overrideMode: prefs.mode,
    source,
    isModeSwitch: false,
  });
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

function resetZipPickerState() {
  state.selectedZipFile = null;
  state.existingZipFilename = '';
  state.existingZipSize = 0;
  state.existingZipPath = '';
  if (dom.archiveZipInput) dom.archiveZipInput.value = '';
  if (dom.zipSelectedBox) dom.zipSelectedBox.hidden = true;
  if (dom.zipSelectedName) dom.zipSelectedName.textContent = '';
  if (dom.zipSelectedSize) dom.zipSelectedSize.textContent = '';
  if (dom.zipDropzoneLabel) dom.zipDropzoneLabel.textContent = DEFAULT_ZIP_DROPZONE_TEXT;
  if (dom.zipDropzone) dom.zipDropzone.classList.remove('is-dragover');
}

function showSelectedZipBox(filename, sizeBytes, note = '') {
  if (!dom.zipSelectedBox) return;
  dom.zipSelectedName.textContent = filename || 'archive.zip';
  const sizeText = sizeBytes ? formatFileSize(sizeBytes) : '';
  dom.zipSelectedSize.textContent = [sizeText, note].filter(Boolean).join(' · ');
  dom.zipSelectedBox.hidden = false;
}

function handleSelectedZipFile(file) {
  if (!file) return;
  const lowerName = String(file.name || '').toLowerCase();
  const isZipExt = lowerName.endsWith('.zip');
  const isZipMime =
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed' ||
    file.type === 'multipart/x-zip' ||
    file.type === '';

  if (!isZipExt && !isZipMime) {
    showToast('Invalid archive file', 'Only .zip archive files are supported.', 'error');
    if (dom.archiveZipInput) dom.archiveZipInput.value = '';
    return;
  }

  if (file.size === 0) {
    showToast('Empty file', 'The selected ZIP file is empty (0 bytes).', 'error');
    if (dom.archiveZipInput) dom.archiveZipInput.value = '';
    return;
  }

  if (file.size > MAX_ZIP_BYTES) {
    showToast(
      'ZIP exceeds 25 MB limit',
      `Selected file is ${formatFileSize(file.size)}. GitHub Contents API supports archives up to 25 MB.`,
      'error',
      6000
    );
    if (dom.archiveZipInput) dom.archiveZipInput.value = '';
    return;
  }

  state.selectedZipFile = file;
  showSelectedZipBox(file.name, file.size, 'Ready to upload');
  if (dom.zipDropzoneLabel) {
    dom.zipDropzoneLabel.textContent = `Selected: ${file.name} (${formatFileSize(file.size)})`;
  }
}

function openAddItemModal() {
  closeMobileSidebar();
  closeAllViewModals({ preserveScrollLock: true });
  if (!ensureWriteAccessOrPrompt()) {
    syncBodyScrollLock();
    return;
  }

  dom.sectionForm.reset();
  dom.editingSectionId.value = '';
  dom.editCodeLoadingNotice.hidden = true;
  if (sectionTagCombobox) {
    sectionTagCombobox.setTags([]);
    sectionTagCombobox.clearInput();
    sectionTagCombobox.close();
  }
  setFormEditorsDisabled(false);
  resetImagePickerState();
  resetZipPickerState();

  const mode = getActiveWorkspaceMode();
  let initialType = 'section';
  if (mode === 'zip-vault') {
    initialType = 'archive';
  } else if (mode === 'code-pages') {
    initialType = 'page';
  } else if (mode === 'code-sections') {
    initialType = 'section';
  } else {
    initialType = state.activeView === 'page' ? 'page' : 'section';
  }

  setFormItemType(initialType, false);

  if (initialType === 'archive') {
    dom.sectionFormModalTitle.textContent = 'Add ZIP Archive';
    dom.sectionFormModalSubtitle.textContent = `Uploads .zip archive (up to 25 MB) into archives/ and updates archives/index.json in ${state.config.owner}/${state.config.repo}.`;
    dom.submitSectionBtnLabel.textContent = 'Upload & Push to GitHub';
  } else {
    dom.sectionFormModalTitle.textContent =
      initialType === 'page' ? 'Add Page' : initialType === 'section' && mode === 'code-sections' ? 'Add Section' : 'Add Code Item';
    dom.sectionFormModalSubtitle.textContent = `Commits files to your folder and updates its type index & data.json in ${state.config.owner}/${state.config.repo}.`;
    dom.submitSectionBtnLabel.textContent = 'Save & Push to GitHub';
  }

  dom.submitSectionBtn.disabled = false;
  updateAllCodeCounters();
  updateTargetFolderPreview();
  openModal(dom.sectionFormModal);
  dom.sectionTitle.focus();
}

async function openEditItemModal(itemId) {
  // Always close any active View Code / View ZIP Archive modal first so Edit never stacks underneath
  closeAllViewModals({ preserveScrollLock: true });

  if (!ensureWriteAccessOrPrompt()) {
    syncBodyScrollLock();
    return;
  }

  const item = findLoadedItemById(itemId);
  if (!item) {
    syncBodyScrollLock();
    return;
  }

  dom.sectionForm.reset();
  dom.editingSectionId.value = item.id;
  dom.sectionTitle.value = item.title;
  if (sectionTagCombobox) {
    sectionTagCombobox.setTags(item.tags || []);
    sectionTagCombobox.clearInput();
    sectionTagCombobox.close();
  } else if (dom.sectionTags) {
    dom.sectionTags.value = item.tags.join(', ');
  }

  resetImagePickerState();
  resetZipPickerState();

  setFormItemType(item.type, false);
  populateCategoryDropdown(item.type, item.category);
  updateTargetFolderPreview();

  const isArchive = item.type === 'archive';

  if (isArchive) {
    if (dom.archiveVersion) dom.archiveVersion.value = item.version || '';
    if (dom.archiveDemoUrl) dom.archiveDemoUrl.value = item.demoUrl || '';
    state.existingZipFilename = item.files?.zip || '';
    state.existingZipSize = item.files?.zipSize || 0;
    state.existingZipPath =
      item.folderPath && item.files?.zip ? `${item.folderPath}/${item.files.zip}` : '';
    if (state.existingZipFilename) {
      showSelectedZipBox(state.existingZipFilename, state.existingZipSize, 'Current ZIP (optional to replace)');
      if (dom.zipDropzoneLabel) {
        dom.zipDropzoneLabel.textContent = 'Click or drop a new .zip to replace the current archive (optional)';
      }
    }
    dom.sectionFormModalTitle.textContent = 'Edit ZIP Archive';
    dom.sectionFormModalSubtitle.textContent = `Editing "${item.folderPath}/" on branch "${state.config.branch}".`;
    dom.submitSectionBtnLabel.textContent = 'Update & Push to GitHub';
  } else {
    dom.sectionFormModalTitle.textContent = item.isLegacy
      ? 'Edit & Migrate Legacy Item'
      : 'Edit Code Item';
    dom.sectionFormModalSubtitle.textContent = item.isLegacy
      ? 'Saving will move this legacy entry into its own GitHub folder.'
      : `Editing "${item.folderPath}/" on branch "${state.config.branch}".`;
    dom.submitSectionBtnLabel.textContent = 'Update & Push to GitHub';
  }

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

  if (isArchive) {
    const hasNotes = Boolean(item.files?.notes || item.files?.other);
    if (!hasNotes) {
      dom.editCodeLoadingNotice.hidden = true;
      setFormEditorsDisabled(false);
      dom.sectionOther.value = '';
      dom.submitSectionBtn.disabled = false;
      updateAllCodeCounters();
      dom.sectionTitle.focus();
      return;
    }

    state.isLoadingEditCode = true;
    if (dom.editCodeLoadingText) {
      dom.editCodeLoadingText.textContent = 'Loading notes.txt from GitHub...';
    }
    dom.editCodeLoadingNotice.hidden = false;
    setFormEditorsDisabled(true);
    dom.submitSectionBtn.disabled = true;

    try {
      const notesPath = `${item.folderPath}/${item.files.notes || item.files.other}`;
      const notesText = await fetchGitHubTextFile(notesPath, state.config);
      if (dom.editingSectionId.value !== item.id) return;
      dom.sectionOther.value = notesText || '';
      updateAllCodeCounters();
    } catch (err) {
      showToast('Failed to load notes', err.message, 'error', 5500);
    } finally {
      state.isLoadingEditCode = false;
      dom.editCodeLoadingNotice.hidden = true;
      setFormEditorsDisabled(false);
      dom.submitSectionBtn.disabled = false;
    }
    return;
  }

  state.isLoadingEditCode = true;
  if (dom.editCodeLoadingText) {
    dom.editCodeLoadingText.textContent = 'Loading code files from GitHub...';
  }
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

async function syncArchiveFolderFilesOnGitHub({
  isEditing,
  oldItem,
  oldFolderPath,
  newFolderPath,
  title,
  notesText,
  zipFile,
  uploadedNewImageBase64,
  uploadedNewImageMime,
  uploadedNewImageBlob,
  newImageFilename,
  versionStamp,
}) {
  const isMoving = !isEditing || !oldFolderPath || oldFolderPath !== newFolderPath;
  const savedFiles = {
    zip: null,
    zipSize: 0,
    image: null,
    notes: null,
    other: null,
  };

  if (isMoving) {
    let zipBase64 = null;
    let zipFilename = null;
    let zipSize = 0;

    if (zipFile) {
      setFormSubmitting(true, 'Encoding ZIP...');
      const encoded = await readFileAsBase64(zipFile);
      zipBase64 = encoded.base64;
      zipFilename = sanitizeZipFilename(zipFile.name, title);
      zipSize = zipFile.size;
    } else if (isEditing && oldItem?.folderPath && oldItem?.files?.zip) {
      setFormSubmitting(true, 'Copying ZIP archive...');
      const oldZipBlob = await fetchPrivateGitHubFileBlob(
        state.config,
        `${oldItem.folderPath}/${oldItem.files.zip}`
      );
      setFormSubmitting(true, 'Encoding ZIP...');
      zipBase64 = await blobToBase64(oldZipBlob);
      zipFilename = oldItem.files.zip;
      zipSize = oldItem.files.zipSize || oldZipBlob.size || 0;
    }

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

    if (zipBase64 && zipFilename) {
      setFormSubmitting(true, `Uploading ZIP (${formatFileSize(zipSize)})...`);
      const zipPath = `${newFolderPath}/${zipFilename}`;
      await putGitHubBase64File(
        zipPath,
        zipBase64,
        `${isEditing ? 'Update' : 'Add'} archive ${title}: ${zipFilename}`,
        destShaByName.get(zipFilename) || null,
        state.config
      );
      savedFiles.zip = zipFilename;
      savedFiles.zipSize = zipSize;
    }

    if (notesText.trim()) {
      setFormSubmitting(true, 'Uploading Notes...');
      await putGitHubBase64File(
        `${newFolderPath}/notes.txt`,
        encodeBase64UTF8(notesText),
        `${isEditing ? 'Update' : 'Add'} archive ${title}: notes.txt`,
        destShaByName.get('notes.txt') || null,
        state.config
      );
      savedFiles.notes = 'notes.txt';
      savedFiles.other = 'notes.txt';
    }

    if (uploadedNewImageBase64 && newImageFilename) {
      setFormSubmitting(true, 'Uploading Preview...');
      const imgTargetPath = `${newFolderPath}/${newImageFilename}`;
      await putGitHubBase64File(
        imgTargetPath,
        uploadedNewImageBase64,
        `${isEditing ? 'Update' : 'Add'} archive ${title}: ${newImageFilename}`,
        destShaByName.get(newImageFilename) || null,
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
      await putGitHubBase64File(
        imgTargetPath,
        copiedImageBase64,
        `Move archive ${title}: ${copiedImageFilename}`,
        destShaByName.get(copiedImageFilename) || null,
        state.config
      );
      savedFiles.image = copiedImageFilename;
      invalidateImageCachePath(imgTargetPath, state.config);
      const blob = copiedImageBlob || base64ToBlob(copiedImageBase64, copiedImageMime);
      storeImageInCaches(imgTargetPath, versionStamp, blob, copiedImageMime, state.config);
    }

    if (isEditing && oldFolderPath && oldFolderPath !== newFolderPath) {
      setFormSubmitting(true, 'Cleaning Old Folder...');
      await deleteGitHubFolderContents(oldFolderPath, `Move archive ${title}`, state.config);
      if (oldItem?.files?.image) {
        invalidateImageCachePath(`${oldFolderPath}/${oldItem.files.image}`, state.config);
      }
    }
  } else {
    // In-place edit (same folderPath)
    const existingFolderFiles = await listGitHubFolderFiles(newFolderPath, state.config);
    const shaByName = new Map(existingFolderFiles.map((f) => [f.name, f.sha]));

    const oldZipName = oldItem?.files?.zip || null;
    if (zipFile) {
      setFormSubmitting(true, 'Encoding ZIP...');
      const encoded = await readFileAsBase64(zipFile);
      const nextZipName = sanitizeZipFilename(zipFile.name, title);
      setFormSubmitting(true, `Uploading ZIP (${formatFileSize(zipFile.size)})...`);
      await putGitHubBase64File(
        `${newFolderPath}/${nextZipName}`,
        encoded.base64,
        `Update archive ${title}: ${nextZipName}`,
        shaByName.get(nextZipName) || null,
        state.config
      );
      savedFiles.zip = nextZipName;
      savedFiles.zipSize = zipFile.size;

      if (oldZipName && oldZipName !== nextZipName && shaByName.has(oldZipName)) {
        setFormSubmitting(true, 'Removing Old ZIP...');
        await deleteGitHubFile(
          `${newFolderPath}/${oldZipName}`,
          `Update archive ${title}: remove old ${oldZipName}`,
          shaByName.get(oldZipName),
          state.config
        );
      }
    } else {
      savedFiles.zip = oldZipName;
      savedFiles.zipSize = oldItem?.files?.zipSize || 0;
    }

    const notesSha = shaByName.get('notes.txt') || null;
    if (notesText.trim()) {
      setFormSubmitting(true, 'Uploading Notes...');
      await putGitHubBase64File(
        `${newFolderPath}/notes.txt`,
        encodeBase64UTF8(notesText),
        `Update archive ${title}: notes.txt`,
        notesSha,
        state.config
      );
      savedFiles.notes = 'notes.txt';
      savedFiles.other = 'notes.txt';
    } else if (notesSha) {
      setFormSubmitting(true, 'Removing notes.txt...');
      await deleteGitHubFile(
        `${newFolderPath}/notes.txt`,
        `Update archive ${title}: remove cleared notes.txt`,
        notesSha,
        state.config
      );
      savedFiles.notes = null;
      savedFiles.other = null;
    }

    const oldImgName = oldItem?.files?.image || null;
    if (uploadedNewImageBase64 && newImageFilename) {
      setFormSubmitting(true, 'Uploading Preview...');
      const imgTargetPath = `${newFolderPath}/${newImageFilename}`;
      await putGitHubBase64File(
        imgTargetPath,
        uploadedNewImageBase64,
        `Update archive ${title}: ${newImageFilename}`,
        shaByName.get(newImageFilename) || null,
        state.config
      );
      savedFiles.image = newImageFilename;

      if (oldImgName && oldImgName !== newImageFilename && shaByName.has(oldImgName)) {
        setFormSubmitting(true, 'Removing Old Preview...');
        await deleteGitHubFile(
          `${newFolderPath}/${oldImgName}`,
          `Update archive ${title}: remove old ${oldImgName}`,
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
          `Update archive ${title}: remove preview image`,
          shaByName.get(oldImgName),
          state.config
        );
        invalidateImageCachePath(`${newFolderPath}/${oldImgName}`, state.config);
      }
      savedFiles.image = null;
    } else {
      savedFiles.image = oldImgName;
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
  const isArchive = newType === 'archive';
  const rawCategory =
    dom.sectionCategory.value === ADD_NEW_CATEGORY_VALUE
      ? state.lastValidCategory
      : dom.sectionCategory.value;
  const category = normalizeCategoryName(rawCategory);
  // Commit any unconfirmed text in the tag combobox, then read sanitized/deduplicated tags
  let tags = [];
  if (sectionTagCombobox) {
    sectionTagCombobox.commitPendingInput();
    sectionTagCombobox.close();
    tags = sectionTagCombobox.getTags();
  } else {
    tags = parseTagsInput(dom.sectionTags.value);
    dom.sectionTags.value = tags.join(', ');
  }

  const archiveVersion = isArchive && dom.archiveVersion ? dom.archiveVersion.value.trim() : '';
  const archiveDemoUrl = isArchive && dom.archiveDemoUrl ? dom.archiveDemoUrl.value.trim() : '';

  const codeValues = {
    html: isArchive ? '' : dom.sectionHtml.value,
    css: isArchive ? '' : dom.sectionCss.value,
    js: isArchive ? '' : dom.sectionJs.value,
    other: dom.sectionOther.value,
  };

  const editingId = dom.editingSectionId.value.trim();
  const isEditing = Boolean(editingId);

  if (!title) {
    showToast('Title required', 'Please enter a title for this item.', 'error');
    dom.sectionTitle.focus();
    return;
  }

  if (isArchive) {
    if (archiveDemoUrl && !isSafeExternalUrl(archiveDemoUrl)) {
      showToast('Invalid Demo URL', 'Please enter a valid http:// or https:// URL.', 'error');
      dom.archiveDemoUrl?.focus();
      return;
    }
    if (!isEditing && !state.selectedZipFile) {
      showToast('ZIP file required', 'Select a .zip archive file (up to 25 MB) before uploading.', 'error');
      return;
    }
    if (state.selectedZipFile && state.selectedZipFile.size > MAX_ZIP_BYTES) {
      showToast('ZIP exceeds 25 MB limit', 'Select a .zip archive smaller than 25 MB.', 'error');
      return;
    }
  } else {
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
  }

  try {
    setFormSubmitting(true, 'Syncing manifest...');
    const latestManifestRes = await fetchManifestFromGitHub(state.config);
    const customCatDraft = {};
    INDEX_TYPE_KEYS.forEach((k) => {
      customCatDraft[k] = [
        ...(latestManifestRes.manifest.customCategories?.[k] || []),
        ...(state.manifest.customCategories?.[k] || []),
      ];
    });
    const mergedCustomCategories = normalizeCustomCategories(customCatDraft);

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
      uploadedNewImageMime =
        state.selectedImageAsset.mimeType || state.selectedImageAsset.mime || 'image/webp';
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

    // Load trash items if needed so folder collision checks ALWAYS respect binned folders
    let trashPeersForCollision = state.trashItems || [];
    if (
      !state.trashLoaded &&
      ((latestManifestRes.manifest?.indexes?.trash?.count || 0) > 0 || latestManifestRes.isLegacy)
    ) {
      try {
        const trashRes = await fetchTrashIndexFromGitHub(state.config);
        trashPeersForCollision = trashRes.items;
        state.trashItems = trashRes.items;
        state.trashSha = trashRes.sha;
        state.trashLoaded = true;
      } catch {
        // Proceed with in-memory trash items if trash index cannot be checked
      }
    }

    // =========================================================================
    // PATH A: Legacy single-file data.json (only for non-archive items)
    // =========================================================================
    if (!isArchive && latestManifestRes.isLegacy && latestManifestRes.legacyItemsByType) {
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
        [...legacyItems, ...trashPeersForCollision],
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
      refreshRepoSize({ cfg: state.config });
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
    // PATH B: Modern v2 Manifest + Type-Wise Split JSON Indexes (Sections, Pages, Archives)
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
      [...targetIndexRes.items, ...trashPeersForCollision],
      editingId || null
    );

    const savedFiles = isArchive
      ? await syncArchiveFolderFilesOnGitHub({
          isEditing,
          oldItem,
          oldFolderPath,
          newFolderPath,
          title,
          notesText: codeValues.other,
          zipFile: state.selectedZipFile,
          uploadedNewImageBase64,
          uploadedNewImageMime,
          uploadedNewImageBlob,
          newImageFilename,
          versionStamp: nowIso,
        })
      : await syncFolderFilesOnGitHub({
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
      ...(isArchive ? { version: archiveVersion, demoUrl: archiveDemoUrl } : {}),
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
    refreshRepoSize({ cfg: state.config });

    if (isEditing && state.viewingItemId === savedItem.id && !dom.viewerModal.hidden) {
      if (isArchive) {
        state.viewerArchiveNotes = codeValues.other;
        state.isLoadingArchiveNotes = false;
        renderViewerHeaderAndImage(savedItem);
        renderArchiveDetailPanel(savedItem);
      } else {
        state.viewerLoadedCode = { ...codeValues };
        renderViewerContent(savedItem);
      }
    }

    showToast(
      isArchive
        ? isEditing
          ? 'Archive updated on GitHub'
          : 'Archive uploaded to GitHub'
        : isEditing
          ? 'Item updated on GitHub'
          : 'Item pushed to GitHub',
      `Saved to ${newFolderPath}/ and updated ${INDEX_TYPES[newType].indexPath}.`,
      'success'
    );
  } catch (err) {
    showToast('Push failed', err.message, 'error', 6500);
  } finally {
    setFormSubmitting(
      false,
      isEditing
        ? 'Update & Push to GitHub'
        : isArchive
          ? 'Upload & Push to GitHub'
          : 'Save & Push to GitHub'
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
  const item = findItemAnywhereById(state.viewingItemId);
  const isArchive = item?.type === 'archive';
  const isPreview = !isArchive && state.activeViewerTab === 'preview';
  const isTrash = Boolean(state.viewingItemIsTrash || item?.isBinned);

  if (dom.viewerDialog) {
    dom.viewerDialog.classList.toggle('is-preview-mode', isPreview);
    dom.viewerDialog.classList.toggle('is-archive-mode', isArchive);
  }
  if (dom.viewerCodeRightWrap) {
    dom.viewerCodeRightWrap.hidden = isArchive;
  }
  if (dom.viewerArchivePanel) {
    dom.viewerArchivePanel.hidden = !isArchive;
  }
  if (dom.viewerOpenLiveBtn) {
    dom.viewerOpenLiveBtn.hidden = isArchive;
  }
  if (dom.viewerLaunchLiveBtn) {
    dom.viewerLaunchLiveBtn.hidden = isArchive;
  }
  if (dom.viewerHeaderPathRow) {
    dom.viewerHeaderPathRow.hidden = !isPreview;
  }
  if (dom.viewerFileSubheader) {
    dom.viewerFileSubheader.hidden = isPreview || isArchive;
  }
  if (dom.viewerTabsPreviewInfo) {
    dom.viewerTabsPreviewInfo.hidden = !isPreview;
  }

  // Read-only Recycle Bin controls inside Viewer Modal
  if (dom.viewerTrashBadge) dom.viewerTrashBadge.hidden = !isTrash;
  if (dom.viewerEditBtn) dom.viewerEditBtn.hidden = isTrash;
  if (dom.viewerDeleteBtn) dom.viewerDeleteBtn.hidden = isTrash;
  if (dom.viewerAddSnapshotBtn) dom.viewerAddSnapshotBtn.hidden = isTrash;
  if (dom.viewerRestoreBtn) dom.viewerRestoreBtn.hidden = !isTrash;
  if (dom.viewerPermDeleteBtn) dom.viewerPermDeleteBtn.hidden = !isTrash;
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
    if (activePreviewResizeCleanup === stopResize) {
      activePreviewResizeCleanup = null;
    }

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

  activePreviewResizeCleanup = stopResize;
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
  const item = findItemAnywhereById(state.viewingItemId);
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

function renderArchiveDetailPanel(item) {
  if (!item || item.type !== 'archive' || !dom.viewerArchivePanel) return;

  if (dom.archiveDetailFilename) {
    dom.archiveDetailFilename.textContent = item.files?.zip || 'No ZIP attached';
  }
  if (dom.archiveDetailSize) {
    const sizeText = item.files?.zipSize ? formatFileSize(item.files.zipSize) : 'Size unknown';
    dom.archiveDetailSize.textContent = `${sizeText} · ZIP Archive`;
  }
  if (dom.archiveDetailVersionBadge) {
    if (item.version) {
      dom.archiveDetailVersionBadge.textContent = item.version;
      dom.archiveDetailVersionBadge.hidden = false;
    } else {
      dom.archiveDetailVersionBadge.textContent = '';
      dom.archiveDetailVersionBadge.hidden = true;
    }
  }
  if (dom.archiveDetailDemoBtn) {
    const safeDemoHref = sanitizeExternalUrl(item.demoUrl);
    if (safeDemoHref) {
      dom.archiveDetailDemoBtn.href = safeDemoHref;
      dom.archiveDetailDemoBtn.setAttribute('target', '_blank');
      dom.archiveDetailDemoBtn.setAttribute('rel', 'noopener noreferrer');
      dom.archiveDetailDemoBtn.hidden = false;
    } else {
      dom.archiveDetailDemoBtn.href = '#';
      dom.archiveDetailDemoBtn.hidden = true;
    }
  }
  if (dom.archiveDetailDownloadBtn) {
    const isBusy = state.downloadingItemIds.has(item.id);
    setArchiveDownloadButtonBusy(dom.archiveDetailDownloadBtn, isBusy);
    if (!item.files?.zip) {
      dom.archiveDetailDownloadBtn.disabled = true;
    }
  }

  if (state.isLoadingArchiveNotes) {
    if (dom.archiveNotesLoading) dom.archiveNotesLoading.hidden = false;
    if (dom.archiveNotesSurface) dom.archiveNotesSurface.hidden = true;
    if (dom.copyArchiveNotesBtn) dom.copyArchiveNotesBtn.disabled = true;
    return;
  }

  if (dom.archiveNotesLoading) dom.archiveNotesLoading.hidden = true;
  if (dom.archiveNotesSurface) dom.archiveNotesSurface.hidden = false;

  const notes = state.viewerArchiveNotes || '';
  if (!notes.trim()) {
    if (dom.archiveNotesEmpty) dom.archiveNotesEmpty.hidden = false;
    if (dom.archiveNotesContent) {
      dom.archiveNotesContent.hidden = true;
      dom.archiveNotesContent.textContent = '';
    }
    if (dom.copyArchiveNotesBtn) dom.copyArchiveNotesBtn.disabled = true;
  } else {
    if (dom.archiveNotesEmpty) dom.archiveNotesEmpty.hidden = true;
    if (dom.archiveNotesContent) {
      dom.archiveNotesContent.hidden = false;
      dom.archiveNotesContent.textContent = notes;
    }
    if (dom.copyArchiveNotesBtn) dom.copyArchiveNotesBtn.disabled = false;
  }
}

async function copyArchiveNotes() {
  const notes = state.viewerArchiveNotes || '';
  if (!notes.trim()) return;
  const copied = await copyTextToClipboard(notes);
  if (copied) {
    const orig = dom.copyArchiveNotesLabel.textContent;
    dom.copyArchiveNotesLabel.textContent = 'Copied';
    showToast('Notes copied', 'Copied archive notes to clipboard.', 'success', 2400);
    window.setTimeout(() => {
      dom.copyArchiveNotesLabel.textContent = orig;
    }, 1800);
  } else {
    showToast('Copy failed', 'Clipboard access was blocked by the browser.', 'error');
  }
}

async function openViewerModal(itemId, { fromTrash = false, initialTab = null } = {}) {
  const item = fromTrash
    ? findTrashItemById(itemId) || findLoadedItemById(itemId)
    : findItemAnywhereById(itemId);
  if (!item) return;

  // If opening a binned item preview from inside Settings > Recycle Bin, hide Settings cleanly
  // so the Viewer Modal (z-index: 1000) never opens underneath Settings (z-index: 1050),
  // and return to Settings > Recycle Bin when the user closes the Viewer.
  if (fromTrash && dom.settingsModal && !dom.settingsModal.hidden) {
    state.reopenSettingsTrashAfterViewer = true;
    closeModal(dom.settingsModal, { deferScrollUnlock: true });
  }

  cleanupLivePreview();
  setViewerFullscreen(false);
  setPreviewViewport('desktop');

  state.viewingItemId = item.id;
  state.viewingItemIsTrash = Boolean(fromTrash || item.isBinned);
  state.viewerTabLockedByUser = false;
  state.viewerHasPreviewImage = false;
  state.viewerLoadedCode = null;
  state.viewerArchiveNotes = '';
  state.isLoadingArchiveNotes = false;

  if (item.type === 'archive') {
    state.activeViewerTab = 'other';
    state.isLoadingViewerCode = false;
    const hasNotes = Boolean(item.files?.notes || item.files?.other);
    const cacheKey = getItemCacheKey(item);
    const cachedNotes = state.codeCache.get(cacheKey)?.other;

    if (!hasNotes) {
      state.viewerArchiveNotes = '';
      state.isLoadingArchiveNotes = false;
    } else if (typeof cachedNotes === 'string') {
      state.viewerArchiveNotes = cachedNotes;
      state.isLoadingArchiveNotes = false;
    } else {
      state.isLoadingArchiveNotes = true;
    }

    syncViewerLayoutMode();
    renderViewerHeaderAndImage(item);
    renderArchiveDetailPanel(item);
    openModal(dom.viewerModal);

    if (state.isLoadingArchiveNotes && item.folderPath) {
      try {
        const notesFilename = item.files.notes || item.files.other;
        const text = await fetchGitHubTextFile(`${item.folderPath}/${notesFilename}`, state.config);
        if (state.viewingItemId !== item.id) return;
        state.viewerArchiveNotes = typeof text === 'string' ? text : '';
        state.codeCache.set(cacheKey, { html: '', css: '', js: '', other: state.viewerArchiveNotes });
      } catch (err) {
        if (state.viewingItemId !== item.id) return;
        state.viewerArchiveNotes = '';
        showToast('Failed to load notes', err.message, 'error', 5000);
      } finally {
        if (state.viewingItemId === item.id) {
          state.isLoadingArchiveNotes = false;
          renderArchiveDetailPanel(item);
        }
      }
    }
    return;
  }

  const openDirectlyToPreview = initialTab === 'preview';
  state.activeViewerTab = openDirectlyToPreview ? 'preview' : getPreferredInitialTab(item);
  if (openDirectlyToPreview) {
    state.viewerTabLockedByUser = true;
  }
  state.isLoadingViewerCode = !item.isLegacy && !state.codeCache.has(getItemCacheKey(item));

  syncViewerLayoutMode();
  renderViewerHeaderAndImage(item);
  updateViewerTabsVisual(item, null);

  if (state.isLoadingViewerCode) {
    if (openDirectlyToPreview) {
      dom.viewerLoadingState.hidden = true;
      dom.viewerCodeSurface.hidden = true;
      dom.viewerPreviewSurface.hidden = false;
      dom.viewerPreviewLoading.hidden = false;
      dom.viewerPreviewEmpty.hidden = true;
      dom.previewStage.hidden = true;
      dom.previewReloadBtn.disabled = true;
      dom.previewOpenTabBtn.href = '#';
      dom.previewOpenTabBtn.setAttribute('aria-disabled', 'true');
      if (dom.viewerTabsPreviewInfo) {
        dom.viewerTabsPreviewInfo.textContent = 'Loading files for preview...';
      }
    } else {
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
  const item = findItemAnywhereById(state.viewingItemId);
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

  const isArchive = item.type === 'archive';
  const typeLabel = isArchive
    ? 'ZIP Archive'
    : item.type === 'page'
      ? 'Full Page'
      : 'UI Section';
  const lastDate = formatDate(item.updatedAt || item.createdAt);

  let sizeText = 'Loading...';
  if (isArchive) {
    sizeText = item.files?.zipSize ? formatFileSize(item.files.zipSize) : '—';
  } else if (code) {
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
    [isArchive ? 'Saved:' : 'Last commit:', lastDate],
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

  if (item.type === 'archive') {
    const pills = [];
    if (item.files?.zip) pills.push(item.files.zip);
    if (item.files?.notes || item.files?.other) pills.push(item.files.notes || item.files.other);
    if (pills.length === 0) pills.push('ZIP Archive');
    pills.forEach((name) => {
      const chip = document.createElement('span');
      chip.className = 'viewer-empty-file-pill';
      chip.textContent = name;
      dom.viewerEmptyFilesList.appendChild(chip);
    });
    return;
  }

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
  const isArchive = item.type === 'archive';
  dom.viewerTitle.textContent = item.title;

  dom.viewerTypeBadge.textContent = INDEX_TYPES[item.type]?.label || 'Section';
  dom.viewerTypeBadge.className = `item-badge ${
    isArchive ? 'item-badge-archive' : isPage ? 'item-badge-page' : 'item-badge-section'
  }`;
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
  dateNode.textContent =
    state.viewingItemIsTrash && item.deletedAt
      ? `Deleted ${formatDate(item.deletedAt)}`
      : `Saved ${formatDate(item.createdAt)}`;
  dom.viewerMeta.appendChild(dateNode);

  if (isArchive && item.version) {
    const sep = document.createElement('span');
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '·';
    dom.viewerMeta.appendChild(sep);

    const verNode = document.createElement('span');
    verNode.textContent = item.version;
    dom.viewerMeta.appendChild(verNode);
  }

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
  const item = findItemAnywhereById(state.viewingItemId);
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
   30-Day Recycle Bin: 2-Stage Notifications & 1-Hour Grace Period Auto-Purge
   ============================================================================ */

let binGraceCountdownInterval = null;

function stopBinGraceCountdownTimer() {
  if (binGraceCountdownInterval !== null) {
    window.clearInterval(binGraceCountdownInterval);
    binGraceCountdownInterval = null;
  }
}

function formatGraceMMSS(ms) {
  const totalSec = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatGraceDurationText(ms) {
  const totalSec = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

function collectWorkspaceAlerts(nowMs = Date.now()) {
  const configured = hasRepoConfig();
  if (!configured) {
    return {
      configured: false,
      inGraceItems: [],
      dueReadOnlyItems: [],
      earlyWarningItems: [],
      safeTrashItems: [],
      trashCount: 0,
      shortestGraceMs: Infinity,
      storageAlert: null,
      hasLegacyMigration: false,
      totalNoticeCount: 0,
      severity: 'clear',
    };
  }

  const graceMap = readBinGraceMap(state.config);
  const items = state.trashItems || [];
  const inGraceItems = [];
  const dueReadOnlyItems = [];
  const earlyWarningItems = [];
  const safeTrashItems = [];
  let shortestGraceMs = Infinity;

  items.forEach((item) => {
    const expMs = new Date(item.expiresAt).getTime();
    if (!Number.isFinite(expMs)) {
      safeTrashItems.push(item);
      return;
    }

    if (nowMs >= expMs) {
      const deadline = Number(graceMap[item.id]);
      const rem = Number.isFinite(deadline) && deadline > 0 ? deadline - nowMs : TRASH_GRACE_MS;
      if (rem > 0) {
        inGraceItems.push({ item, remainingMs: rem });
        if (rem < shortestGraceMs) shortestGraceMs = rem;
      } else if (!hasWriteConfig()) {
        dueReadOnlyItems.push(item);
      } else {
        inGraceItems.push({ item, remainingMs: 0 });
        shortestGraceMs = 0;
      }
    } else if (expMs - nowMs <= TRASH_EARLY_WARN_MS) {
      const daysLeft = Math.max(1, Math.ceil((expMs - nowMs) / (24 * 60 * 60 * 1000)));
      earlyWarningItems.push({ item, daysLeft, remainingMs: expMs - nowMs });
    } else {
      safeTrashItems.push(item);
    }
  });

  const trashCount = Math.max(items.length, getManifestTrashCount());
  let storageAlert = null;
  if (state.repoSizeKB !== null && Number.isFinite(state.repoSizeKB)) {
    if (state.repoSizeKB > REPO_SIZE_DANGER_KB) {
      storageAlert = {
        level: 'danger',
        sizeText: formatRepoSizeFromKB(state.repoSizeKB),
        message: `Repository is at ${formatRepoSizeFromKB(state.repoSizeKB)} / 1.5 GB. Consider creating Repo 2.`,
      };
    } else if (state.repoSizeKB >= REPO_SIZE_WARN_KB) {
      storageAlert = {
        level: 'warning',
        sizeText: formatRepoSizeFromKB(state.repoSizeKB),
        message: `Repository storage (${formatRepoSizeFromKB(state.repoSizeKB)}) exceeded 1.2 GB of the 1.5 GB soft target.`,
      };
    }
  }

  const hasLegacyMigration =
    Boolean(state.isLegacyManifest) && getActiveWorkspaceMode() !== 'zip-vault';

  const urgentCount = inGraceItems.length + dueReadOnlyItems.length;
  const warningCount = earlyWarningItems.length + (storageAlert ? 1 : 0);
  const infoCount =
    (safeTrashItems.length > 0 || (trashCount > 0 && urgentCount === 0 && earlyWarningItems.length === 0)
      ? 1
      : 0) + (hasLegacyMigration ? 1 : 0);

  const totalNoticeCount = urgentCount + warningCount + infoCount;

  let severity = 'clear';
  if (urgentCount > 0) severity = 'urgent';
  else if (warningCount > 0) severity = 'warning';
  else if (infoCount > 0) severity = 'info';

  return {
    configured: true,
    inGraceItems,
    dueReadOnlyItems,
    earlyWarningItems,
    safeTrashItems,
    trashCount,
    shortestGraceMs,
    storageAlert,
    hasLegacyMigration,
    totalNoticeCount,
    severity,
  };
}

/**
 * Updates subtle inside-Settings navigation indicators ONLY (zero badges on front dashboard):
 * - Recycle Bin nav item count badge (hidden when 0, amber if <= 3d left, red if in 1-hour grace)
 * - Storage & Cache nav item amber/red dot (shown when repo > 1.2 GB)
 * - Legacy v1 -> v2 Migration card visibility inside Storage & Cache
 */
function renderSettingsSidebarBadges(nowMs = Date.now()) {
  const summary = collectWorkspaceAlerts(nowMs);

  if (dom.settingsNavBinBadge) {
    const count = summary.configured ? summary.trashCount : 0;
    const isUrgent = summary.inGraceItems.length + summary.dueReadOnlyItems.length > 0;
    const isWarning = !isUrgent && summary.earlyWarningItems.length > 0;

    dom.settingsNavBinBadge.classList.remove('is-warning', 'is-urgent');
    if (count > 0) {
      dom.settingsNavBinBadge.textContent = String(count);
      dom.settingsNavBinBadge.hidden = false;
      if (isUrgent) {
        dom.settingsNavBinBadge.classList.add('is-urgent');
      } else if (isWarning) {
        dom.settingsNavBinBadge.classList.add('is-warning');
      }
    } else {
      dom.settingsNavBinBadge.textContent = '';
      dom.settingsNavBinBadge.hidden = true;
    }
  }

  if (dom.settingsNavStorageDot) {
    const hasStorageAlert = Boolean(summary.configured && summary.storageAlert);
    dom.settingsNavStorageDot.hidden = !hasStorageAlert;
    dom.settingsNavStorageDot.classList.toggle(
      'is-danger',
      Boolean(hasStorageAlert && summary.storageAlert.level === 'danger')
    );
  }

  if (dom.settingsMigrationCard) {
    dom.settingsMigrationCard.hidden = !summary.hasLegacyMigration;
  }
}

/**
 * Renders the full Recycle Bin experience inside Settings > Recycle Bin
 * (header count, Empty Recycle Bin action, built-in notices/timeline strip,
 * search + category filter, and responsive binned item cards grid).
 */
function renderSettingsRecycleBin(nowMs = Date.now()) {
  const configured = hasRepoConfig();
  const items = configured ? state.trashItems || [] : [];
  const summary = collectWorkspaceAlerts(nowMs);
  const expiredCount = summary.inGraceItems.length + summary.dueReadOnlyItems.length;

  // 1. Header subtitle & Empty Bin button
  if (dom.settingsBinSummary) {
    if (!configured) {
      dom.settingsBinSummary.textContent = 'Connect a GitHub workspace to manage deleted items';
    } else {
      const total = Math.max(items.length, getManifestTrashCount());
      dom.settingsBinSummary.textContent = `${total} ${total === 1 ? 'item' : 'items'} in Recycle Bin`;
    }
  }

  if (dom.emptyTrashBtn) {
    dom.emptyTrashBtn.disabled =
      !configured || items.length === 0 || state.isSaving || state.isAutoPurgingBin;
  }

  // 2. Built-in Notices & Timeline Strip (Urgent 1-hour grace / Amber <= 3 days / Calm 30-day info)
  if (dom.settingsBinGraceNotice) {
    if (configured && expiredCount > 0) {
      dom.settingsBinGraceNotice.hidden = false;
      if (dom.settingsBinGraceText) {
        dom.settingsBinGraceText.textContent = '';
        const itemWord = expiredCount === 1 ? 'item' : 'items';

        if (summary.inGraceItems.length > 0 && Number.isFinite(summary.shortestGraceMs)) {
          if (dom.settingsBinGraceTitle) {
            dom.settingsBinGraceTitle.textContent = 'Urgent: Expired items in 1-hour grace countdown';
          }
          dom.settingsBinGraceText.appendChild(
            document.createTextNode(
              `${expiredCount} expired ${itemWord} will be permanently deleted from GitHub in `
            )
          );
          const chip = document.createElement('span');
          chip.className = 'bin-grace-countdown-chip tabular-nums';
          chip.id = 'settingsBinGraceCountdownChip';
          chip.textContent = formatGraceMMSS(summary.shortestGraceMs);
          dom.settingsBinGraceText.appendChild(chip);

          const suffix = hasWriteConfig()
            ? ' — restore now if needed.'
            : ' — add a GitHub PAT in Workspaces to auto-purge or restore.';
          dom.settingsBinGraceText.appendChild(document.createTextNode(suffix));
        } else {
          if (dom.settingsBinGraceTitle) {
            dom.settingsBinGraceTitle.textContent = 'Expired items passed the 1-hour grace window';
          }
          dom.settingsBinGraceText.textContent = `${expiredCount} expired ${itemWord} passed the 1-hour grace window. Add a GitHub PAT in Workspaces to permanently delete or restore.`;
        }
      }
      if (dom.settingsPurgeExpiredBtn) {
        dom.settingsPurgeExpiredBtn.disabled = state.isSaving || state.isAutoPurgingBin;
      }
    } else {
      dom.settingsBinGraceNotice.hidden = true;
    }
  }

  if (dom.settingsBinWarningNotice) {
    const warnCount = summary.earlyWarningItems.length;
    if (configured && warnCount > 0) {
      dom.settingsBinWarningNotice.hidden = false;
      if (dom.settingsBinWarningText) {
        dom.settingsBinWarningText.textContent = `${warnCount} ${
          warnCount === 1 ? 'item has' : 'items have'
        } 3 days or less remaining before permanent deletion. Restore any items you want to keep.`;
      }
    } else {
      dom.settingsBinWarningNotice.hidden = true;
    }
  }

  if (dom.settingsBinInfoNotice) {
    dom.settingsBinInfoNotice.hidden =
      configured && (expiredCount > 0 || summary.earlyWarningItems.length > 0);
  }

  // 3. Loading state
  const isInitialLoading = configured && state.trashLoading && !state.trashLoaded && items.length === 0;
  if (dom.settingsBinLoading) {
    dom.settingsBinLoading.hidden = !isInitialLoading;
  }
  if (isInitialLoading) {
    if (dom.settingsBinControls) dom.settingsBinControls.hidden = true;
    if (dom.settingsBinEmpty) dom.settingsBinEmpty.hidden = true;
    if (dom.settingsBinGrid) dom.settingsBinGrid.textContent = '';
    return;
  }

  // 4. Search & Category filter controls
  if (dom.settingsBinControls) {
    dom.settingsBinControls.hidden = !configured || items.length === 0;
  }

  if (dom.settingsBinSearchInput && dom.settingsBinSearchInput.value !== state.settingsBinSearch) {
    dom.settingsBinSearchInput.value = state.settingsBinSearch;
  }

  if (dom.settingsBinCategorySelect) {
    const categorySet = new Set();
    items.forEach((item) => {
      const cat = (item.category || 'Uncategorized').trim() || 'Uncategorized';
      categorySet.add(cat);
    });
    const sortedCategories = Array.from(categorySet).sort((a, b) => a.localeCompare(b));
    if (state.settingsBinCategory !== 'all' && !categorySet.has(state.settingsBinCategory)) {
      state.settingsBinCategory = 'all';
    }

    dom.settingsBinCategorySelect.textContent = '';
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All Categories';
    dom.settingsBinCategorySelect.appendChild(allOpt);

    sortedCategories.forEach((cat) => {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      dom.settingsBinCategorySelect.appendChild(opt);
    });
    dom.settingsBinCategorySelect.value = state.settingsBinCategory;
  }

  // 5. Filter & sort binned items (soonest-expiring / expired first)
  const query = String(state.settingsBinSearch || '').trim().toLowerCase();
  const selectedCat = state.settingsBinCategory || 'all';

  const filteredItems = items
    .filter((item) => {
      const itemCat = (item.category || 'Uncategorized').trim() || 'Uncategorized';
      if (selectedCat !== 'all' && itemCat !== selectedCat) return false;
      if (!query) return true;
      const haystack = [
        item.title || '',
        itemCat,
        ...(Array.isArray(item.tags) ? item.tags : []),
        INDEX_TYPES[item.originalType || item.type]?.label || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    })
    .sort((a, b) => {
      const expA = new Date(a.expiresAt).getTime();
      const expB = new Date(b.expiresAt).getTime();
      const safeA = Number.isFinite(expA) ? expA : Number.MAX_SAFE_INTEGER;
      const safeB = Number.isFinite(expB) ? expB : Number.MAX_SAFE_INTEGER;
      return safeA - safeB;
    });

  // 6. Render grid or clean empty state
  if (dom.settingsBinGrid) {
    dom.settingsBinGrid.textContent = '';
  }

  if (!configured) {
    if (dom.settingsBinEmpty) dom.settingsBinEmpty.hidden = false;
    if (dom.settingsBinEmptyTitle) dom.settingsBinEmptyTitle.textContent = 'No workspace connected';
    if (dom.settingsBinEmptyDesc) {
      dom.settingsBinEmptyDesc.textContent =
        'Connect a GitHub repository in Workspaces to view and restore Recycle Bin items.';
    }
    if (dom.settingsBinResetFilterBtn) dom.settingsBinResetFilterBtn.hidden = true;
    return;
  }

  if (items.length === 0) {
    if (dom.settingsBinEmpty) dom.settingsBinEmpty.hidden = false;
    if (dom.settingsBinEmptyTitle) dom.settingsBinEmptyTitle.textContent = 'Recycle Bin is empty';
    if (dom.settingsBinEmptyDesc) {
      dom.settingsBinEmptyDesc.textContent =
        'Deleted sections, pages, and ZIP archives stay safely here for 30 days before permanent removal from GitHub.';
    }
    if (dom.settingsBinResetFilterBtn) dom.settingsBinResetFilterBtn.hidden = true;
    return;
  }

  if (filteredItems.length === 0) {
    if (dom.settingsBinEmpty) dom.settingsBinEmpty.hidden = false;
    if (dom.settingsBinEmptyTitle) dom.settingsBinEmptyTitle.textContent = 'No matching Recycle Bin items';
    if (dom.settingsBinEmptyDesc) {
      dom.settingsBinEmptyDesc.textContent =
        'Try clearing your search query or choosing a different category filter.';
    }
    if (dom.settingsBinResetFilterBtn) dom.settingsBinResetFilterBtn.hidden = false;
    return;
  }

  if (dom.settingsBinEmpty) dom.settingsBinEmpty.hidden = true;

  if (dom.settingsBinGrid) {
    const frag = document.createDocumentFragment();
    filteredItems.forEach((item) => {
      frag.appendChild(buildItemCard(item, { forceBinned: true }));
    });
    dom.settingsBinGrid.appendChild(frag);
  }
}

/**
 * Renders the Emergency-Only Auto-Delete Popup Modal (triggered ONLY when
 * 1+ items have passed their 30-day expiresAt deadline and entered the 1-hour grace window).
 */
function renderEmergencyTrashModal(expiredItems, shortestRemainingMs, { overdueReadOnly = false } = {}) {
  if (!dom.emergencyTrashModal) return;

  const list = Array.isArray(expiredItems) ? expiredItems : [];
  const count = list.length;
  const itemWord = count === 1 ? 'item' : 'items';

  if (dom.emergencyTrashTitle) {
    dom.emergencyTrashTitle.textContent = 'Urgent: Expired Recycle Bin Items';
  }
  if (dom.emergencyTrashDesc) {
    dom.emergencyTrashDesc.textContent = overdueReadOnly
      ? `${count} expired ${itemWord} passed the 30-day retention and 1-hour grace window. Add a GitHub PAT in Workspaces to permanently delete or restore.`
      : `${count} expired ${itemWord} passed the 30-day retention window and will be permanently deleted from GitHub when the 1-hour grace countdown finishes.`;
  }
  if (dom.emergencyTrashCountdownLabel) {
    dom.emergencyTrashCountdownLabel.textContent = overdueReadOnly
      ? 'Grace window elapsed'
      : 'Permanent deletion in';
  }
  if (dom.emergencyTrashCountdown) {
    dom.emergencyTrashCountdown.textContent = overdueReadOnly
      ? '00:00'
      : formatGraceMMSS(shortestRemainingMs);
  }

  if (dom.emergencyTrashList) {
    dom.emergencyTrashList.textContent = '';
    const MAX_VISIBLE = 5;
    list.slice(0, MAX_VISIBLE).forEach((item) => {
      const li = document.createElement('li');
      li.className = 'emergency-trash-item';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'emergency-trash-item-title';
      titleSpan.textContent = item.title || 'Untitled item';

      const typeKey = item.originalType || item.type || 'section';
      const typeMeta = INDEX_TYPES[typeKey] || INDEX_TYPES.section;
      const typeBadge = document.createElement('span');
      typeBadge.className = 'emergency-trash-item-type';
      typeBadge.textContent = typeMeta.label;

      li.appendChild(titleSpan);
      li.appendChild(typeBadge);
      dom.emergencyTrashList.appendChild(li);
    });

    if (count > MAX_VISIBLE) {
      const moreLi = document.createElement('li');
      moreLi.className = 'emergency-trash-more';
      const extra = count - MAX_VISIBLE;
      moreLi.textContent = `and ${extra} more expired ${extra === 1 ? 'item' : 'items'}`;
      dom.emergencyTrashList.appendChild(moreLi);
    }
  }

  if (dom.emergencyTrashPurgeBtn) {
    dom.emergencyTrashPurgeBtn.disabled = state.isSaving || state.isAutoPurgingBin;
  }
}

function openEmergencyTrashModal(expiredItems, shortestRemainingMs, options = {}) {
  if (!dom.emergencyTrashModal) return;
  renderEmergencyTrashModal(expiredItems, shortestRemainingMs, options);
  if (dom.emergencyTrashModal.hidden) {
    openModal(dom.emergencyTrashModal);
  }
}

function closeEmergencyTrashModal({ preserveScrollLock = false } = {}) {
  if (!dom.emergencyTrashModal || dom.emergencyTrashModal.hidden) return;
  closeModal(dom.emergencyTrashModal, { deferScrollUnlock: preserveScrollLock });
}

function getExpiredTrashItems(nowMs = Date.now()) {
  return (state.trashItems || []).filter((item) => {
    const exp = new Date(item.expiresAt).getTime();
    return Number.isFinite(exp) && nowMs >= exp;
  });
}

function tickBinGraceCountdown() {
  if (!hasRepoConfig() || state.trashItems.length === 0) {
    stopBinGraceCountdownTimer();
    closeEmergencyTrashModal();
    renderSettingsSidebarBadges();
    if (dom.settingsModal && !dom.settingsModal.hidden && state.activeSettingsTab === 'recycle-bin') {
      renderSettingsRecycleBin();
    }
    return;
  }

  const now = Date.now();
  const graceMap = readBinGraceMap(state.config);
  let shortestRemainingMs = Infinity;
  let activeGraceCount = 0;
  let hasDueItem = false;

  for (const item of state.trashItems) {
    const expMs = new Date(item.expiresAt).getTime();
    if (!Number.isFinite(expMs) || now < expMs) continue;

    const deadline = Number(graceMap[item.id]);
    if (!Number.isFinite(deadline)) continue;

    const rem = deadline - now;
    if (rem <= 0) {
      hasDueItem = true;
    } else {
      activeGraceCount += 1;
      if (rem < shortestRemainingMs) {
        shortestRemainingMs = rem;
      }
    }
  }

  // 1. Update live countdown in Emergency Auto-Delete Popup Modal without rebuilding DOM
  if (dom.emergencyTrashCountdown && activeGraceCount > 0 && Number.isFinite(shortestRemainingMs)) {
    dom.emergencyTrashCountdown.textContent = formatGraceMMSS(shortestRemainingMs);
  }

  // 2. Update live countdown chip inside Settings > Recycle Bin notice box
  const settingsChipEl = document.getElementById('settingsBinGraceCountdownChip');
  if (settingsChipEl && activeGraceCount > 0 && Number.isFinite(shortestRemainingMs)) {
    settingsChipEl.textContent = formatGraceMMSS(shortestRemainingMs);
  }

  // 3. Update any visible pulsing red card pills inside Settings > Recycle Bin grid
  document.querySelectorAll('[data-bin-grace-id]').forEach((el) => {
    const id = el.getAttribute('data-bin-grace-id');
    const deadline = id ? Number(graceMap[id]) : NaN;
    if (Number.isFinite(deadline)) {
      const rem = deadline - now;
      el.textContent =
        rem > 0 ? `Auto-deleting in ${formatGraceDurationText(rem)}` : 'Auto-deleting now...';
    }
  });

  if (hasDueItem || activeGraceCount === 0) {
    evaluateRecycleBinNotificationsAndGrace();
  }
}

function startBinGraceCountdownTimer() {
  if (binGraceCountdownInterval !== null) return;
  binGraceCountdownInterval = window.setInterval(tickBinGraceCountdown, 1000);
}

/**
 * Silent background 30-day check & strict emergency-only 1-hour grace evaluation:
 * - Safe items (> 3 days left) and <= 3 day early warnings NEVER interrupt the front dashboard
 *   (no banners, no badges, no warning popups, no toasts on main dashboard; visible only inside Settings > Recycle Bin).
 * - Expired items (now >= expiresAt) receive a guaranteed 1-hour localStorage-persisted grace window
 *   and trigger the dedicated Emergency Auto-Delete Popup Modal (unless dismissed for this session
 *   or while user is already reviewing Settings / confirming deletion).
 * - Automatically purges expired items from GitHub once the 1-hour grace period reaches 00:00 (when PAT is present).
 */
function evaluateRecycleBinNotificationsAndGrace() {
  if (!hasRepoConfig()) {
    stopBinGraceCountdownTimer();
    closeEmergencyTrashModal();
    renderSettingsSidebarBadges();
    return;
  }

  const items = state.trashItems || [];
  const graceMap = readBinGraceMap(state.config);
  const validIds = new Set(items.map((it) => it.id));
  let graceMapDirty = false;

  // Prune stale IDs that were restored or already deleted
  Object.keys(graceMap).forEach((id) => {
    if (!validIds.has(id)) {
      delete graceMap[id];
      graceMapDirty = true;
    }
  });

  if (items.length === 0) {
    if (graceMapDirty) writeBinGraceMap(graceMap, state.config);
    stopBinGraceCountdownTimer();
    closeEmergencyTrashModal();
    renderSettingsSidebarBadges();
    if (dom.settingsModal && !dom.settingsModal.hidden && state.activeSettingsTab === 'recycle-bin') {
      renderSettingsRecycleBin();
    }
    return;
  }

  const now = Date.now();
  const inGraceItems = [];
  const dueForAutoPurgeItems = [];

  items.forEach((item) => {
    const expMs = new Date(item.expiresAt).getTime();
    if (!Number.isFinite(expMs)) return;

    if (now >= expMs) {
      let graceDeadline = Number(graceMap[item.id]);
      if (!Number.isFinite(graceDeadline) || graceDeadline <= 0) {
        // First time seen expired -> start guaranteed 1-hour safety grace window
        graceDeadline = now + TRASH_GRACE_MS;
        graceMap[item.id] = graceDeadline;
        graceMapDirty = true;
      }

      if (now >= graceDeadline) {
        dueForAutoPurgeItems.push(item);
      } else {
        inGraceItems.push({ item, remainingMs: graceDeadline - now });
      }
    }
  });

  if (graceMapDirty) {
    writeBinGraceMap(graceMap, state.config);
  }

  // Manage background 1-second timer for active 1-hour grace countdowns
  if (inGraceItems.length > 0) {
    startBinGraceCountdownTimer();
  } else {
    stopBinGraceCountdownTimer();
  }

  // Update inside-Settings navigation badges and Recycle Bin panel (if open)
  renderSettingsSidebarBadges(now);
  if (dom.settingsModal && !dom.settingsModal.hidden && state.activeSettingsTab === 'recycle-bin') {
    renderSettingsRecycleBin(now);
  }

  // Strict Emergency-Only Popup Trigger (ONLY for 30+ day expired items in 1-hour grace window)
  const ns = getCacheNamespace(state.config);
  const urgentItems = [
    ...inGraceItems.map((entry) => entry.item),
    ...(!hasWriteConfig() ? dueForAutoPurgeItems : []),
  ];

  if (urgentItems.length > 0) {
    const shortestRemainingMs =
      inGraceItems.length > 0 ? Math.min(...inGraceItems.map((entry) => entry.remainingMs)) : 0;
    const overdueReadOnly = inGraceItems.length === 0 && dueForAutoPurgeItems.length > 0;
    const dismissedForSession = state.emergencyPopupDismissedNamespaces.has(ns);
    const settingsOpen = Boolean(dom.settingsModal && !dom.settingsModal.hidden);
    const permDeleteOpen = Boolean(dom.permanentDeleteModal && !dom.permanentDeleteModal.hidden);

    if (!dismissedForSession && !settingsOpen && !permDeleteOpen) {
      openEmergencyTrashModal(urgentItems, shortestRemainingMs, { overdueReadOnly });
    } else if (dom.emergencyTrashModal && !dom.emergencyTrashModal.hidden) {
      renderEmergencyTrashModal(urgentItems, shortestRemainingMs, { overdueReadOnly });
    }
  } else {
    closeEmergencyTrashModal();
  }

  // Automatic Permanent Deletion ONLY after the 1-hour grace window has elapsed AND PAT is present
  if (
    dueForAutoPurgeItems.length > 0 &&
    hasWriteConfig() &&
    !state.isAutoPurgingBin &&
    !state.isSaving &&
    now >= (state.binAutoPurgeBackoffUntil || 0)
  ) {
    runAutoPurgeExpiredItems(dueForAutoPurgeItems.map((it) => it.id));
  }
}

async function runAutoPurgeExpiredItems(targetIds) {
  if (!Array.isArray(targetIds) || targetIds.length === 0) return;
  if (state.isAutoPurgingBin || state.isSaving || !hasWriteConfig()) return;

  const targetNamespace = getCacheNamespace(state.config);
  state.isAutoPurgingBin = true;
  renderSidebarNavCounts();

  try {
    const purgedCount = await permanentlyDeleteTrashItems(targetIds, {
      commitPrefix: 'Auto-purge expired Recycle Bin item',
      expectedNamespace: targetNamespace,
      silentProgress: true,
    });
    if (purgedCount > 0 && getCacheNamespace(state.config) === targetNamespace) {
      showToast(
        'Expired items auto-purged',
        `Auto-purged ${purgedCount} expired ${
          purgedCount === 1 ? 'item' : 'items'
        } from GitHub after the 1-hour grace period.`,
        'info',
        5500
      );
    }
  } catch (err) {
    state.binAutoPurgeBackoffUntil = Date.now() + 60 * 1000;
    if (getCacheNamespace(state.config) === targetNamespace) {
      showToast('Auto-purge deferred', err.message, 'warning', 5500);
    }
  } finally {
    state.isAutoPurgingBin = false;
    if (getCacheNamespace(state.config) === targetNamespace) {
      evaluateRecycleBinNotificationsAndGrace();
      renderAll();
    }
  }
}

/* ============================================================================
   Soft Delete (Move to Recycle Bin), Restore & Permanent Deletion Flows
   ============================================================================ */

function openDeleteModal(itemId) {
  if (!ensureWriteAccessOrPrompt()) return;

  const item = findLoadedItemById(itemId);
  if (!item) return;

  state.pendingDeleteId = item.id;
  dom.deleteSectionName.textContent = `"${item.title}"`;
  dom.deleteFolderPath.textContent = item.folderPath
    ? `${item.folderPath}/`
    : 'data.json (legacy entry)';
  openModal(dom.deleteModal);
}

/**
 * Fast Soft Delete: moves item metadata from its source type index into trash/index.json
 * with deletedAt + expiresAt (+30 days) WITHOUT deleting or moving files on GitHub.
 */
async function handleConfirmDelete() {
  if (!state.pendingDeleteId || state.isSaving) return;
  if (!ensureWriteAccessOrPrompt()) return;

  const targetId = state.pendingDeleteId;
  const targetItem = findLoadedItemById(targetId);
  if (!targetItem) {
    closeModal(dom.deleteModal);
    state.pendingDeleteId = null;
    return;
  }

  const title = targetItem.title || 'item';
  const type = normalizeTypeKey(targetItem.type);

  const spinner = dom.confirmDeleteBtn.querySelector('.btn-spinner');
  const label = dom.confirmDeleteBtn.querySelector('.btn-label');

  state.isSaving = true;
  dom.confirmDeleteBtn.disabled = true;
  if (spinner) spinner.hidden = false;
  setSyncIndicator(true);

  try {
    const nowIso = new Date().toISOString();
    const expiresAtIso = new Date(Date.now() + TRASH_RETENTION_MS).toISOString();

    if (label) label.textContent = 'Reading repository...';
    const [latestManifestRes, latestTrashRes] = await Promise.all([
      fetchManifestFromGitHub(state.config),
      fetchTrashIndexFromGitHub(state.config),
    ]);

    let itemToTrash = targetItem;

    if (latestManifestRes.isLegacy && latestManifestRes.legacyItemsByType) {
      const allLegacy = [
        ...(latestManifestRes.legacyItemsByType.section || []),
        ...(latestManifestRes.legacyItemsByType.page || []),
      ];
      const freshMatch = allLegacy.find((it) => it.id === targetId);
      if (freshMatch) itemToTrash = freshMatch;

      const trashedEntry = normalizeTrashItem({
        ...serializeItemForIndex(itemToTrash),
        originalType: type,
        deletedAt: nowIso,
        expiresAt: expiresAtIso,
      });
      const updatedTrashItems = [
        trashedEntry,
        ...latestTrashRes.items.filter((it) => it.id !== targetId),
      ];

      if (label) label.textContent = 'Updating Recycle Bin...';
      const newTrashSha = await commitTrashIndexToGitHub(
        updatedTrashItems,
        latestTrashRes.sha,
        `Move ${type} to Recycle Bin: ${title}`,
        state.config
      );

      if (label) label.textContent = 'Updating data.json...';
      const remaining = allLegacy.filter((it) => it.id !== targetId);
      const legacyPayload = {
        version: 2,
        customCategories: latestManifestRes.manifest.customCategories,
        items: remaining.map(serializeItemForIndex),
      };
      const freshMeta = await fetchGitHubFileRaw(MANIFEST_FILE_PATH, state.config);
      const newSha = await putGitHubBase64File(
        MANIFEST_FILE_PATH,
        encodeBase64UTF8(`${JSON.stringify(legacyPayload, null, 2)}\n`),
        `Move ${type} to Recycle Bin: ${title}`,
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
      state.manifest.indexes.trash = {
        path: TRASH_INDEX_PATH,
        count: updatedTrashItems.length,
        updatedAt: nowIso,
      };
      state.trashItems = updatedTrashItems;
      state.trashSha = newTrashSha;
      state.trashLoaded = true;
      state.trashSyncedTimestamp = nowIso;
      writeCachedTrashIndex(updatedTrashItems, nowIso, state.config);
      writeCachedManifest(state.manifest, true, state.config);
    } else {
      if (label) label.textContent = `Updating ${INDEX_TYPES[type].indexPath}...`;
      const typeIndexRes = await fetchTypeIndexFromGitHub(type, state.config);
      const freshMatch = typeIndexRes.items.find((it) => it.id === targetId);
      if (freshMatch) itemToTrash = freshMatch;

      const updatedTypeItems = typeIndexRes.items.filter((it) => it.id !== targetId);
      const trashedEntry = normalizeTrashItem({
        ...serializeItemForIndex(itemToTrash),
        originalType: type,
        deletedAt: nowIso,
        expiresAt: expiresAtIso,
      });
      const updatedTrashItems = [
        trashedEntry,
        ...latestTrashRes.items.filter((it) => it.id !== targetId),
      ];

      // Write trash/index.json FIRST so metadata is never lost if a subsequent request fails
      if (label) label.textContent = 'Moving to Recycle Bin...';
      const newTrashSha = await commitTrashIndexToGitHub(
        updatedTrashItems,
        latestTrashRes.sha,
        `Move ${type} to Recycle Bin: ${title}`,
        state.config
      );

      if (label) label.textContent = `Updating ${INDEX_TYPES[type].indexPath}...`;
      const newIdxSha = await commitTypeIndexToGitHub(
        type,
        updatedTypeItems,
        typeIndexRes.sha,
        `Move ${type} to Recycle Bin: ${title}`,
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
      nextManifest.indexes.trash = {
        path: TRASH_INDEX_PATH,
        count: updatedTrashItems.length,
        updatedAt: nowIso,
      };

      const freshManifestMeta = await fetchGitHubFileRaw(MANIFEST_FILE_PATH, state.config);
      const newManifestSha = await commitManifestToGitHub(
        nextManifest,
        freshManifestMeta?.sha || latestManifestRes.sha,
        `Move ${type} to Recycle Bin: ${title}`,
        state.config
      );

      state.itemsByType[type] = updatedTypeItems;
      state.indexShas[type] = newIdxSha;
      state.loadedTypes.add(type);
      state.indexSyncedTimestamps[type] = nowIso;
      state.trashItems = updatedTrashItems;
      state.trashSha = newTrashSha;
      state.trashLoaded = true;
      state.trashSyncedTimestamp = nowIso;
      state.manifest = nextManifest;
      state.manifestSha = newManifestSha;

      writeCachedTypeIndex(type, updatedTypeItems, nowIso, state.config);
      writeCachedTrashIndex(updatedTrashItems, nowIso, state.config);
      writeCachedManifest(nextManifest, false, state.config);
    }

    state.syncStatus = 'synced';
    state.pendingDeleteId = null;

    closeModal(dom.deleteModal);
    if (state.viewingItemId === targetId || (dom.viewerModal && !dom.viewerModal.hidden)) {
      closeAllViewModals();
    }

    evaluateRecycleBinNotificationsAndGrace();
    renderAll();
    showToast(
      'Moved to Recycle Bin',
      `"${title}" will be kept in the Recycle Bin for 30 days. You can restore it anytime.`,
      'success'
    );
  } catch (err) {
    showToast('Move to Recycle Bin failed', err.message, 'error', 6000);
  } finally {
    state.isSaving = false;
    dom.confirmDeleteBtn.disabled = false;
    if (spinner) spinner.hidden = true;
    if (label) label.textContent = 'Move to Recycle Bin';
    setSyncIndicator(false);
  }
}

/**
 * Restores a binned item from trash/index.json back to its originalType index.
 */
async function handleRestoreTrashItem(itemId) {
  if (!itemId || state.isSaving || state.isAutoPurgingBin) return;
  if (!ensureWriteAccessOrPrompt()) return;

  const binnedItem = findTrashItemById(itemId);
  if (!binnedItem) return;

  const title = binnedItem.title || 'item';
  const targetType = normalizeTypeKey(binnedItem.originalType || binnedItem.type);

  state.isSaving = true;
  setSyncIndicator(true);
  renderAll();

  try {
    const nowIso = new Date().toISOString();
    const [latestManifestRes, latestTrashRes] = await Promise.all([
      fetchManifestFromGitHub(state.config),
      fetchTrashIndexFromGitHub(state.config),
    ]);

    const freshTrashItem = latestTrashRes.items.find((it) => it.id === itemId) || binnedItem;
    const restoredItem = normalizeItem({
      ...serializeItemForIndex(freshTrashItem),
      type: targetType,
    });
    const remainingTrash = latestTrashRes.items.filter((it) => it.id !== itemId);

    if (latestManifestRes.isLegacy && latestManifestRes.legacyItemsByType) {
      const legacyItems = [
        ...(latestManifestRes.legacyItemsByType.section || []),
        ...(latestManifestRes.legacyItemsByType.page || []),
      ].filter((it) => it.id !== itemId);
      legacyItems.unshift(restoredItem);

      const freshMeta = await fetchGitHubFileRaw(MANIFEST_FILE_PATH, state.config);
      const legacyPayload = {
        version: 2,
        customCategories: latestManifestRes.manifest.customCategories,
        items: legacyItems.map(serializeItemForIndex),
      };
      const newSha = await putGitHubBase64File(
        MANIFEST_FILE_PATH,
        encodeBase64UTF8(`${JSON.stringify(legacyPayload, null, 2)}\n`),
        `Restore ${targetType} from Recycle Bin: ${title}`,
        freshMeta?.sha || latestManifestRes.sha,
        state.config
      );

      const newTrashSha = await commitTrashIndexToGitHub(
        remainingTrash,
        latestTrashRes.sha,
        `Restore ${targetType} from Recycle Bin: ${title}`,
        state.config
      );

      const byType = createEmptyTypeMap(() => []);
      legacyItems.forEach((it) => byType[it.type].push(it));
      state.itemsByType = byType;
      state.manifestSha = newSha;
      state.manifest.updatedAt = nowIso;
      INDEX_TYPE_KEYS.forEach((k) => {
        state.manifest.indexes[k].count = byType[k].length;
        state.manifest.indexes[k].updatedAt = nowIso;
        state.loadedTypes.add(k);
        state.indexSyncedTimestamps[k] = nowIso;
        writeCachedTypeIndex(k, byType[k], nowIso, state.config);
      });
      state.manifest.indexes.trash = {
        path: TRASH_INDEX_PATH,
        count: remainingTrash.length,
        updatedAt: nowIso,
      };
      state.trashItems = remainingTrash;
      state.trashSha = newTrashSha;
      state.trashLoaded = true;
      state.trashSyncedTimestamp = nowIso;
      writeCachedTrashIndex(remainingTrash, nowIso, state.config);
      writeCachedManifest(state.manifest, true, state.config);
    } else {
      const targetIndexRes = await fetchTypeIndexFromGitHub(targetType, state.config);
      const updatedTargetItems = [
        restoredItem,
        ...targetIndexRes.items.filter((it) => it.id !== itemId),
      ];

      // Restore into target index FIRST, then remove from trash/index.json
      const newTargetSha = await commitTypeIndexToGitHub(
        targetType,
        updatedTargetItems,
        targetIndexRes.sha,
        `Restore ${targetType} from Recycle Bin: ${title}`,
        state.config
      );

      const newTrashSha = await commitTrashIndexToGitHub(
        remainingTrash,
        latestTrashRes.sha,
        `Restore ${targetType} from Recycle Bin: ${title}`,
        state.config
      );

      const nextManifest = normalizeManifestObject(latestManifestRes.manifest);
      nextManifest.updatedAt = nowIso;
      nextManifest.indexes[targetType] = {
        path: INDEX_TYPES[targetType].indexPath,
        count: updatedTargetItems.length,
        updatedAt: nowIso,
      };
      nextManifest.indexes.trash = {
        path: TRASH_INDEX_PATH,
        count: remainingTrash.length,
        updatedAt: nowIso,
      };

      const freshManifestMeta = await fetchGitHubFileRaw(MANIFEST_FILE_PATH, state.config);
      const newManifestSha = await commitManifestToGitHub(
        nextManifest,
        freshManifestMeta?.sha || latestManifestRes.sha,
        `Restore ${targetType} from Recycle Bin: ${title}`,
        state.config
      );

      state.itemsByType[targetType] = updatedTargetItems;
      state.indexShas[targetType] = newTargetSha;
      state.loadedTypes.add(targetType);
      state.indexSyncedTimestamps[targetType] = nowIso;
      state.trashItems = remainingTrash;
      state.trashSha = newTrashSha;
      state.trashLoaded = true;
      state.trashSyncedTimestamp = nowIso;
      state.manifest = nextManifest;
      state.manifestSha = newManifestSha;

      writeCachedTypeIndex(targetType, updatedTargetItems, nowIso, state.config);
      writeCachedTrashIndex(remainingTrash, nowIso, state.config);
      writeCachedManifest(nextManifest, false, state.config);
    }

    // Cancel any active 1-hour grace timer for this item
    clearBinGraceForItems([itemId], state.config);
    state.syncStatus = 'synced';

    if (state.viewingItemId === itemId) {
      closeAllViewModals();
    }

    evaluateRecycleBinNotificationsAndGrace();
    renderAll();
    showToast(
      'Item restored',
      `"${title}" has been restored to ${INDEX_TYPES[targetType].pluralLabel}.`,
      'success'
    );
  } catch (err) {
    showToast('Restore failed', err.message, 'error', 6000);
  } finally {
    state.isSaving = false;
    setSyncIndicator(false);
    renderAll();
  }
}

/**
 * Shared atomic permanent deletion routine used by:
 * - Single Delete Permanently
 * - Empty Recycle Bin
 * - Delete Expired Now
 * - 1-Hour Grace Period Auto-Purge Engine
 */
async function permanentlyDeleteTrashItems(
  targetIds,
  { commitPrefix = 'Permanently delete', onProgress = null, expectedNamespace = null } = {}
) {
  const idSet = new Set(targetIds || []);
  if (idSet.size === 0) return 0;

  const cfg = state.config;
  const ns = expectedNamespace || getCacheNamespace(cfg);

  const [latestManifestRes, latestTrashRes] = await Promise.all([
    fetchManifestFromGitHub(cfg),
    fetchTrashIndexFromGitHub(cfg),
  ]);
  if (getCacheNamespace(state.config) !== ns) return 0;

  const itemsToDelete = latestTrashRes.items.filter((it) => idSet.has(it.id));
  if (itemsToDelete.length === 0) {
    clearBinGraceForItems(Array.from(idSet), cfg);
    state.trashItems = latestTrashRes.items;
    state.trashSha = latestTrashRes.sha;
    state.trashLoaded = true;
    return 0;
  }

  for (let i = 0; i < itemsToDelete.length; i += 1) {
    if (getCacheNamespace(state.config) !== ns) return 0;
    const item = itemsToDelete[i];
    if (typeof onProgress === 'function') {
      onProgress(
        itemsToDelete.length === 1
          ? 'Deleting files from GitHub...'
          : `Deleting files (${i + 1}/${itemsToDelete.length})...`
      );
    }
    await deleteItemFilesFromGitHub(item, `${commitPrefix}: ${item.title}`, cfg);
  }

  if (getCacheNamespace(state.config) !== ns) return 0;

  const remainingTrash = latestTrashRes.items.filter((it) => !idSet.has(it.id));
  const nowIso = new Date().toISOString();

  if (typeof onProgress === 'function') {
    onProgress('Updating Recycle Bin index...');
  }
  const newTrashSha = await commitTrashIndexToGitHub(
    remainingTrash,
    latestTrashRes.sha,
    `${commitPrefix} (${itemsToDelete.length} ${itemsToDelete.length === 1 ? 'item' : 'items'})`,
    cfg
  );

  if (!latestManifestRes.isLegacy) {
    if (typeof onProgress === 'function') {
      onProgress('Updating data.json...');
    }
    const nextManifest = normalizeManifestObject(latestManifestRes.manifest);
    nextManifest.updatedAt = nowIso;
    nextManifest.indexes.trash = {
      path: TRASH_INDEX_PATH,
      count: remainingTrash.length,
      updatedAt: nowIso,
    };
    const freshManifestMeta = await fetchGitHubFileRaw(MANIFEST_FILE_PATH, cfg);
    const newManifestSha = await commitManifestToGitHub(
      nextManifest,
      freshManifestMeta?.sha || latestManifestRes.sha,
      `${commitPrefix} (${itemsToDelete.length} ${itemsToDelete.length === 1 ? 'item' : 'items'})`,
      cfg
    );
    state.manifest = nextManifest;
    state.manifestSha = newManifestSha;
    writeCachedManifest(nextManifest, false, cfg);
  } else {
    state.manifest.indexes.trash = {
      path: TRASH_INDEX_PATH,
      count: remainingTrash.length,
      updatedAt: nowIso,
    };
    writeCachedManifest(state.manifest, true, cfg);
  }

  state.trashItems = remainingTrash;
  state.trashSha = newTrashSha;
  state.trashLoaded = true;
  state.trashSyncedTimestamp = nowIso;
  writeCachedTrashIndex(remainingTrash, nowIso, cfg);
  clearBinGraceForItems(
    itemsToDelete.map((it) => it.id),
    cfg
  );

  if (state.viewingItemId && idSet.has(state.viewingItemId)) {
    closeAllViewModals();
  }

  refreshRepoSize({ cfg });
  return itemsToDelete.length;
}

function openPermanentDeleteModal(action) {
  if (!action || state.isSaving || state.isAutoPurgingBin) return;
  if (!ensureWriteAccessOrPrompt()) return;

  if (action.mode === 'single') {
    const item = findTrashItemById(action.itemId);
    if (!item) return;
    state.pendingPermanentAction = { mode: 'single', itemId: item.id };
    dom.permanentDeleteTitle.textContent = 'Permanently Delete Item';
    dom.permanentDeleteMessage.textContent = `Permanently delete "${item.title}" from GitHub? This cannot be undone.`;
    if (dom.permanentDeleteSub) {
      dom.permanentDeleteSub.textContent = item.folderPath
        ? `All files inside ${item.folderPath}/ will be erased immediately.`
        : 'This entry will be permanently erased from the Recycle Bin.';
      dom.permanentDeleteSub.hidden = false;
    }
    dom.confirmPermanentDeleteLabel.textContent = 'Delete Permanently';
  } else if (action.mode === 'empty-all') {
    const count = state.trashItems.length;
    if (count === 0) return;
    state.pendingPermanentAction = { mode: 'empty-all' };
    dom.permanentDeleteTitle.textContent = 'Empty Recycle Bin';
    dom.permanentDeleteMessage.textContent = `Permanently delete all ${count} ${
      count === 1 ? 'item' : 'items'
    } in the Recycle Bin from GitHub? This cannot be undone.`;
    if (dom.permanentDeleteSub) {
      dom.permanentDeleteSub.textContent =
        'All files and folders belonging to every binned item will be permanently removed from your repository.';
      dom.permanentDeleteSub.hidden = false;
    }
    dom.confirmPermanentDeleteLabel.textContent = 'Empty Recycle Bin';
  } else if (action.mode === 'purge-expired') {
    const expired = getExpiredTrashItems();
    if (expired.length === 0) return;
    state.pendingPermanentAction = { mode: 'purge-expired' };
    dom.permanentDeleteTitle.textContent = 'Delete Expired Items Now';
    dom.permanentDeleteMessage.textContent = `Permanently delete ${expired.length} expired ${
      expired.length === 1 ? 'item' : 'items'
    } from GitHub immediately instead of waiting for the 1-hour grace window? This cannot be undone.`;
    if (dom.permanentDeleteSub) {
      dom.permanentDeleteSub.textContent =
        'Unexpired Recycle Bin items will remain untouched.';
      dom.permanentDeleteSub.hidden = false;
    }
    dom.confirmPermanentDeleteLabel.textContent = 'Delete Expired Now';
  } else {
    return;
  }

  openModal(dom.permanentDeleteModal);
}

async function handleConfirmPermanentDelete() {
  const action = state.pendingPermanentAction;
  if (!action || state.isSaving || state.isAutoPurgingBin) return;
  if (!ensureWriteAccessOrPrompt()) return;

  let targetIds = [];
  let commitPrefix = 'Permanently delete item';
  let successTitle = 'Permanently deleted';

  if (action.mode === 'single') {
    targetIds = action.itemId ? [action.itemId] : [];
  } else if (action.mode === 'empty-all') {
    targetIds = state.trashItems.map((it) => it.id);
    commitPrefix = 'Empty Recycle Bin';
    successTitle = 'Recycle Bin emptied';
  } else if (action.mode === 'purge-expired') {
    targetIds = getExpiredTrashItems().map((it) => it.id);
    commitPrefix = 'Purge expired Recycle Bin item';
    successTitle = 'Expired items deleted';
  }

  if (targetIds.length === 0) {
    closeModal(dom.permanentDeleteModal);
    state.pendingPermanentAction = null;
    return;
  }

  const spinner = dom.confirmPermanentDeleteBtn?.querySelector('.btn-spinner');
  state.isSaving = true;
  if (dom.confirmPermanentDeleteBtn) dom.confirmPermanentDeleteBtn.disabled = true;
  if (spinner) spinner.hidden = false;
  setSyncIndicator(true);

  try {
    const deletedCount = await permanentlyDeleteTrashItems(targetIds, {
      commitPrefix,
      onProgress: (text) => {
        if (dom.confirmPermanentDeleteLabel) {
          dom.confirmPermanentDeleteLabel.textContent = text;
        }
      },
    });

    state.syncStatus = 'synced';
    state.pendingPermanentAction = null;
    state.returnToEmergencyModalOnCancel = false;
    closeModal(dom.permanentDeleteModal);
    evaluateRecycleBinNotificationsAndGrace();
    renderAll();

    showToast(
      successTitle,
      `Permanently deleted ${deletedCount} ${
        deletedCount === 1 ? 'item' : 'items'
      } and cleaned up GitHub files.`,
      'success'
    );
  } catch (err) {
    showToast('Permanent delete failed', err.message, 'error', 6000);
  } finally {
    state.isSaving = false;
    if (dom.confirmPermanentDeleteBtn) dom.confirmPermanentDeleteBtn.disabled = false;
    if (spinner) spinner.hidden = true;
    if (dom.confirmPermanentDeleteLabel) {
      dom.confirmPermanentDeleteLabel.textContent = 'Delete Permanently';
    }
    setSyncIndicator(false);
    renderAll();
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
    setActiveView(getDefaultViewForWorkspace());
  });

  // Sidebar Workspace Switcher Dropdown
  if (dom.workspaceSwitcherBtn) {
    dom.workspaceSwitcherBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleWorkspaceSwitcher();
    });
  }
  if (dom.openWorkspaceManagerFromMenuBtn) {
    dom.openWorkspaceManagerFromMenuBtn.addEventListener('click', () => {
      openWorkspaceManagerModal({ mode: 'active', tab: 'workspaces' });
    });
  }
  document.addEventListener('click', (e) => {
    if (
      state.workspaceSwitcherOpen &&
      dom.workspaceSwitcherWrap &&
      !dom.workspaceSwitcherWrap.contains(e.target)
    ) {
      closeWorkspaceSwitcher();
    }
  });

  // Mode-Aware Sidebar Navigation (Lazy-Loads Per View)
  dom.navAllItemsBtn.addEventListener('click', () => setActiveView('all'));
  dom.navSectionsBtn.addEventListener('click', () => setActiveView('section'));
  dom.navPagesBtn.addEventListener('click', () => setActiveView('page'));
  if (dom.navArchivesBtn) {
    dom.navArchivesBtn.addEventListener('click', () => setActiveView('archive'));
  }

  // Clean Single-Button Sidebar Footer -> Settings & Control Center
  if (dom.sidebarSettingsBtn) {
    dom.sidebarSettingsBtn.addEventListener('click', () => {
      openSettingsModal({ tab: 'workspaces' });
    });
  }

  // 2-Column Settings & Control Center Left Navigation Sidebar
  [
    dom.settingsNavWorkspaces,
    dom.settingsNavRecycleBin,
    dom.settingsNavStorage,
    dom.settingsNavPreferences,
  ].forEach((navBtn) => {
    if (!navBtn) return;
    navBtn.addEventListener('click', () => {
      const targetTab = navBtn.getAttribute('data-settings-tab');
      switchSettingsTab(targetTab);
    });
  });

  // In-Settings Recycle Bin Controls (Search, Category Filter, Empty Bin, Delete Expired)
  if (dom.settingsBinSearchInput) {
    dom.settingsBinSearchInput.addEventListener('input', (e) => {
      state.settingsBinSearch = e.target.value;
      renderSettingsRecycleBin();
    });
  }
  if (dom.settingsBinCategorySelect) {
    dom.settingsBinCategorySelect.addEventListener('change', (e) => {
      state.settingsBinCategory = e.target.value || 'all';
      renderSettingsRecycleBin();
    });
  }
  if (dom.settingsBinResetFilterBtn) {
    dom.settingsBinResetFilterBtn.addEventListener('click', () => {
      state.settingsBinSearch = '';
      state.settingsBinCategory = 'all';
      if (dom.settingsBinSearchInput) dom.settingsBinSearchInput.value = '';
      if (dom.settingsBinCategorySelect) dom.settingsBinCategorySelect.value = 'all';
      renderSettingsRecycleBin();
    });
  }
  if (dom.settingsPurgeExpiredBtn) {
    dom.settingsPurgeExpiredBtn.addEventListener('click', () => {
      state.returnToEmergencyModalOnCancel = false;
      openPermanentDeleteModal({ mode: 'purge-expired' });
    });
  }
  if (dom.emptyTrashBtn) {
    dom.emptyTrashBtn.addEventListener('click', () => {
      state.returnToEmergencyModalOnCancel = false;
      openPermanentDeleteModal({ mode: 'empty-all' });
    });
  }

  // Emergency-Only Auto-Delete Popup Actions
  if (dom.emergencyTrashReviewBtn) {
    dom.emergencyTrashReviewBtn.addEventListener('click', () => {
      closeEmergencyTrashModal({ preserveScrollLock: true });
      openSettingsModal({ tab: 'recycle-bin' });
    });
  }
  if (dom.emergencyTrashPurgeBtn) {
    dom.emergencyTrashPurgeBtn.addEventListener('click', () => {
      closeEmergencyTrashModal({ preserveScrollLock: true });
      state.returnToEmergencyModalOnCancel = true;
      openPermanentDeleteModal({ mode: 'purge-expired' });
    });
  }
  if (dom.emergencyTrashDismissBtn) {
    dom.emergencyTrashDismissBtn.addEventListener('click', () => {
      if (hasRepoConfig()) {
        state.emergencyPopupDismissedNamespaces.add(getCacheNamespace(state.config));
      }
      state.returnToEmergencyModalOnCancel = false;
      closeEmergencyTrashModal();
    });
  }

  if (dom.refreshRepoSizeBtn) {
    dom.refreshRepoSizeBtn.addEventListener('click', () => {
      if (hasRepoConfig()) {
        refreshRepoSize({ cfg: state.config, manual: true });
      }
    });
  }

  if (dom.prefPageSizeGroup) {
    dom.prefPageSizeGroup.querySelectorAll('[data-page-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setPageSize(Number(btn.getAttribute('data-page-size')));
      });
    });
  }
  if (dom.prefThemeDarkBtn) {
    dom.prefThemeDarkBtn.addEventListener('click', () => applyTheme('dark'));
  }
  if (dom.prefThemeLightBtn) {
    dom.prefThemeLightBtn.addEventListener('click', () => applyTheme('light'));
  }

  // Image Compression Preferences Controls
  if (dom.prefImgModeGroup) {
    dom.prefImgModeGroup.querySelectorAll('[data-img-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateImageCompressionPrefs({ mode: btn.getAttribute('data-img-mode') });
      });
    });
  }
  if (dom.prefImgQualityGroup) {
    dom.prefImgQualityGroup.querySelectorAll('[data-img-quality]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateImageCompressionPrefs({ qualityPreset: btn.getAttribute('data-img-quality') });
      });
    });
  }
  if (dom.prefImgMaxWidthGroup) {
    dom.prefImgMaxWidthGroup.querySelectorAll('[data-img-max-width]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateImageCompressionPrefs({ maxWidth: Number(btn.getAttribute('data-img-max-width')) });
      });
    });
  }
  if (dom.prefImgTallGuardToggle) {
    dom.prefImgTallGuardToggle.addEventListener('change', (e) => {
      updateImageCompressionPrefs({ tallScreenshotGuard: Boolean(e.target.checked) });
    });
  }
  if (dom.prefImgSmartWebpToggle) {
    dom.prefImgSmartWebpToggle.addEventListener('change', (e) => {
      updateImageCompressionPrefs({ smartWebpRecompress: Boolean(e.target.checked) });
    });
  }
  if (dom.prefImgTargetSizeGroup) {
    dom.prefImgTargetSizeGroup.querySelectorAll('[data-img-target-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateImageCompressionPrefs({
          targetSizeKB: Number(btn.getAttribute('data-img-target-size')),
        });
      });
    });
  }

  // Live A/B Mode Switcher inside Add/Edit Upload Preview Card
  if (dom.imagePreviewModeGroup) {
    dom.imagePreviewModeGroup.querySelectorAll('[data-preview-img-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-preview-img-mode');
        if (!state.rawSelectedImageFile || !nextMode || state.isCompressingImage) return;
        if (nextMode === state.selectedImageMode) return;
        processRawSelectedImage(state.rawSelectedImageFile, {
          overrideMode: nextMode,
          source: 'switch',
          isModeSwitch: true,
        });
      });
    });
  }

  if (dom.prefQuickAddBtn) {
    dom.prefQuickAddBtn.addEventListener('click', () => {
      closeModal(dom.settingsModal);
      openAddItemModal();
    });
  }
  if (dom.prefQuickSyncBtn) {
    dom.prefQuickSyncBtn.addEventListener('click', () => {
      closeModal(dom.settingsModal);
      if (hasRepoConfig()) {
        loadLibrary({ force: true, silent: false });
      }
    });
  }

  // Primary Action Triggers
  dom.headerAddItemBtn.addEventListener('click', openAddItemModal);
  dom.emptyPrimaryActionBtn.addEventListener('click', openAddItemModal);

  dom.setupOpenSettingsBtn.addEventListener('click', () =>
    openWorkspaceManagerModal({ mode: 'new', tab: 'workspaces' })
  );
  if (dom.setupImportBackupBtn && dom.importWorkspacesInput) {
    dom.setupImportBackupBtn.addEventListener('click', () => {
      dom.importWorkspacesInput.click();
    });
  }
  dom.errorSettingsBtn.addEventListener('click', () => openSettingsModal({ tab: 'workspaces' }));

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

  // Combined Search, Category, Tag, Sort & Pagination Controls
  dom.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    resetPagination();
    renderAll();
  });

  dom.clearSearchBtn.addEventListener('click', () => {
    state.searchQuery = '';
    dom.searchInput.value = '';
    resetPagination();
    dom.searchInput.focus();
    renderAll();
  });

  dom.categoryFilterSelect.addEventListener('change', (e) => {
    state.activeCategory = e.target.value;
    resetPagination();
    renderAll();
  });

  dom.sortSelect.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    resetPagination();
    renderAll();
  });

  if (dom.loadMoreBtn) {
    dom.loadMoreBtn.addEventListener('click', handleLoadMore);
  }

  dom.clearTagFilterBtn.addEventListener('click', () => {
    state.activeTag = null;
    resetPagination();
    renderAll();
  });

  dom.emptyResetFiltersBtn.addEventListener('click', resetFilters);

  // Settings & Control Center Modal (Workspaces + Backup + Storage & Cache)
  dom.settingsForm.addEventListener('submit', handleSaveSettings);
  dom.testConnectionBtn.addEventListener('click', handleTestConnection);
  dom.clearSettingsBtn.addEventListener('click', handleClearSettings);

  if (dom.refreshCacheStatsBtn) {
    dom.refreshCacheStatsBtn.addEventListener('click', () => {
      refreshBrowserCacheStats();
    });
  }
  if (dom.clearCacheOnlyBtn) {
    dom.clearCacheOnlyBtn.addEventListener('click', () => {
      openCacheConfirmModal('clear-cache');
    });
  }
  if (dom.wipeAllDataBtn) {
    dom.wipeAllDataBtn.addEventListener('click', () => {
      openCacheConfirmModal('wipe-all');
    });
  }
  if (dom.confirmCacheActionBtn) {
    dom.confirmCacheActionBtn.addEventListener('click', handleConfirmCacheAction);
  }

  if (dom.wmNewWorkspaceBtn) {
    dom.wmNewWorkspaceBtn.addEventListener('click', () => {
      resetWorkspaceForm();
      dom.wsName.focus();
    });
  }

  if (dom.ghOwner) {
    dom.ghOwner.addEventListener('input', updateReusePatVisibility);
  }
  if (dom.reusePatCheckbox) {
    dom.reusePatCheckbox.addEventListener('change', () => {
      const reusing = dom.reusePatCheckbox.checked;
      dom.ghToken.disabled = reusing;
      if (dom.ghTokenFieldWrap) {
        dom.ghTokenFieldWrap.classList.toggle('is-reused', reusing);
      }
      if (!reusing) {
        dom.ghToken.focus();
      }
    });
  }

  if (dom.exportWorkspacesBtn) {
    dom.exportWorkspacesBtn.addEventListener('click', handleExportWorkspaces);
  }
  if (dom.importWorkspacesBtn && dom.importWorkspacesInput) {
    dom.importWorkspacesBtn.addEventListener('click', () => {
      dom.importWorkspacesInput.click();
    });
    dom.importWorkspacesInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        handleImportWorkspacesFile(file);
      }
    });
  }

  dom.toggleTokenVisibilityBtn.addEventListener('click', () => {
    setTokenVisibility(dom.ghToken.type === 'password');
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

  initSectionTagCombobox();
  dom.sectionForm.addEventListener('submit', handleSectionFormSubmit);

  dom.sectionImageInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) {
      handleSelectedImageFile(file, { source: 'picker' });
    }
  });

  // Archive ZIP File Picker & Drag-and-Drop (Max 25 MB)
  if (dom.archiveZipInput) {
    dom.archiveZipInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) {
        handleSelectedZipFile(file);
      }
    });
  }
  if (dom.zipDropzone) {
    ['dragenter', 'dragover'].forEach((evtName) => {
      dom.zipDropzone.addEventListener(evtName, (e) => {
        e.preventDefault();
        dom.zipDropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((evtName) => {
      dom.zipDropzone.addEventListener(evtName, (e) => {
        e.preventDefault();
        dom.zipDropzone.classList.remove('is-dragover');
      });
    });
    dom.zipDropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) {
        handleSelectedZipFile(file);
      }
    });
  }
  if (dom.clearZipBtn) {
    dom.clearZipBtn.addEventListener('click', () => {
      state.selectedZipFile = null;
      if (dom.archiveZipInput) dom.archiveZipInput.value = '';
      if (state.existingZipFilename) {
        showSelectedZipBox(
          state.existingZipFilename,
          state.existingZipSize,
          'Current ZIP (optional to replace)'
        );
        if (dom.zipDropzoneLabel) {
          dom.zipDropzoneLabel.textContent =
            'Click or drop a new .zip to replace the current archive (optional)';
        }
      } else {
        if (dom.zipSelectedBox) dom.zipSelectedBox.hidden = true;
        if (dom.zipDropzoneLabel) dom.zipDropzoneLabel.textContent = DEFAULT_ZIP_DROPZONE_TEXT;
      }
    });
  }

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
    const item = findItemAnywhereById(state.viewingItemId);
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

  if (dom.archiveDetailDownloadBtn) {
    dom.archiveDetailDownloadBtn.addEventListener('click', () => {
      const item = findItemAnywhereById(state.viewingItemId);
      if (item && item.type === 'archive') {
        triggerArchiveDownload(item, dom.archiveDetailDownloadBtn);
      }
    });
  }
  if (dom.copyArchiveNotesBtn) {
    dom.copyArchiveNotesBtn.addEventListener('click', copyArchiveNotes);
  }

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
    const itemId = state.viewingItemId;
    if (itemId && !state.viewingItemIsTrash) {
      closeAllViewModals({ preserveScrollLock: true });
      openEditItemModal(itemId);
    }
  });

  dom.viewerDeleteBtn.addEventListener('click', () => {
    if (state.viewingItemId && !state.viewingItemIsTrash) {
      openDeleteModal(state.viewingItemId);
    }
  });

  if (dom.viewerRestoreBtn) {
    dom.viewerRestoreBtn.addEventListener('click', () => {
      if (state.viewingItemId && state.viewingItemIsTrash) {
        handleRestoreTrashItem(state.viewingItemId);
      }
    });
  }

  if (dom.viewerPermDeleteBtn) {
    dom.viewerPermDeleteBtn.addEventListener('click', () => {
      if (state.viewingItemId && state.viewingItemIsTrash) {
        openPermanentDeleteModal({ mode: 'single', itemId: state.viewingItemId });
      }
    });
  }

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
      const itemId = state.viewingItemId;
      if (itemId && !state.viewingItemIsTrash) {
        closeAllViewModals({ preserveScrollLock: true });
        openEditItemModal(itemId);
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

  // Soft Delete & Permanent Delete Confirmations
  dom.confirmDeleteBtn.addEventListener('click', handleConfirmDelete);
  if (dom.confirmPermanentDeleteBtn) {
    dom.confirmPermanentDeleteBtn.addEventListener('click', handleConfirmPermanentDelete);
  }

  // Modal Close Controls
  const handleClosePermanentDeleteModal = () => {
    const returnToEmergency = Boolean(state.returnToEmergencyModalOnCancel);
    state.pendingPermanentAction = null;
    state.returnToEmergencyModalOnCancel = false;
    closeModal(dom.permanentDeleteModal);
    if (returnToEmergency) {
      evaluateRecycleBinNotificationsAndGrace();
    }
  };

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.isSaving || state.isMigrating) return;
      const modalId = btn.getAttribute('data-close-modal');
      const modalEl = modalId ? document.getElementById(modalId) : null;
      if (modalEl) {
        if (modalEl === dom.viewerModal) {
          closeAllViewModals();
        } else if (modalEl === dom.permanentDeleteModal) {
          handleClosePermanentDeleteModal();
        } else {
          closeModal(modalEl);
        }
      }
    });
  });

  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay && !state.isSaving && !state.isMigrating) {
        if (overlay === dom.emergencyTrashModal) {
          if (hasRepoConfig()) {
            state.emergencyPopupDismissedNamespaces.add(getCacheNamespace(state.config));
          }
          closeEmergencyTrashModal();
          return;
        }
        if (overlay === dom.viewerModal) {
          closeAllViewModals();
        } else if (overlay === dom.permanentDeleteModal) {
          handleClosePermanentDeleteModal();
        } else {
          closeModal(overlay);
        }
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !state.isSaving && !state.isMigrating) {
      if (sectionTagCombobox && sectionTagCombobox.isDropdownOpen()) {
        sectionTagCombobox.close();
        return;
      }
      if (state.workspaceSwitcherOpen) {
        closeWorkspaceSwitcher();
        return;
      }
      if (dom.imageLightboxModal && !dom.imageLightboxModal.hidden) {
        closeImageLightbox();
        return;
      }
      if (dom.emergencyTrashModal && !dom.emergencyTrashModal.hidden) {
        if (hasRepoConfig()) {
          state.emergencyPopupDismissedNamespaces.add(getCacheNamespace(state.config));
        }
        closeEmergencyTrashModal();
        return;
      }
      if (dom.permanentDeleteModal && !dom.permanentDeleteModal.hidden) {
        handleClosePermanentDeleteModal();
        return;
      }
      if (dom.cacheConfirmModal && !dom.cacheConfirmModal.hidden) {
        closeModal(dom.cacheConfirmModal);
        state.pendingCacheAction = null;
        return;
      }
      if (dom.deleteModal && !dom.deleteModal.hidden) {
        closeModal(dom.deleteModal);
        return;
      }
      if (dom.viewerModal && !dom.viewerModal.hidden) {
        closeAllViewModals();
        return;
      }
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

  syncPreferencesUI();
}

function toggleTheme() {
  applyTheme(state.theme === 'light' ? 'dark' : 'light');
}

function init() {
  initWorkspaces();
  state.repoSizeKB = hasRepoConfig() ? readCachedRepoSize(state.config) : null;
  applyTheme(state.theme, { persist: false });
  bindEvents();
  renderAll();
  if (hasRepoConfig()) {
    loadLibrary({ force: false, silent: true });
  }
}

init();
