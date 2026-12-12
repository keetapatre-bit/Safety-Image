/**
 * Safety Image & Promotion Activities - Google Apps Script Backend
 * Database: Google Sheets (Safety_Records, Master_Config)
 * File Storage: Google Drive Folder (Safety_Image_Uploads)
 */

const APP_CONFIG = {
  APP_TITLE: 'Safety Image Tracker',
  RECORDS_SHEET: 'Safety_Records',
  CONFIG_SHEET: 'Master_Config',
  SPREADSHEET_NAME: 'Safety Image Promotion Database',
  DRIVE_FOLDER_NAME: 'Safety_Image_Uploads',
  PROP_SPREADSHEET_ID: 'SAFETY_SPREADSHEET_ID',
  PROP_FOLDER_ID: 'SAFETY_DRIVE_FOLDER_ID',
  HEADERS: [
    'ID',
    'CreatedAt',
    'ActivityDate',
    'MonthYear',
    'Department',
    'Location',
    'Category',
    'Title',
    'Description',
    'ActionTaken',
    'ReporterName',
    'Status',
    'ImageFileId',
    'ImageUrl',
    'ThumbnailUrl'
  ],
  DEFAULT_DEPARTMENTS: [
    'QMR / QMPM',
    'Production',
    'Engineering / Maintenance',
    'Warehouse / Logistics',
    'Quality Control (QC)',
    'Safety / Environment (SHE)',
    'Admin / HR'
  ],
  DEFAULT_CATEGORIES: [
    'Safety Promotion Activity',
    'Unsafe Condition',
    'Unsafe Act',
    'Near Miss',
    '5S / Housekeeping',
    'PPE Compliance',
    'Fire & Emergency',
    'Good Practice / Kiken Yochi'
  ],
  DEFAULT_STATUSES: [
    'Open',
    'In Progress',
    'Closed'
  ]
};

/**
 * Web App entry point.
 * Supports HTML Web App UI by default, or JSON API via ?mode=json&action=list
 */
function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  if (params.mode === 'json') {
    return handleJsonGet_(params);
  }

  const template = HtmlService.createTemplateFromFile('Index');
  template.appTitle = APP_CONFIG.APP_TITLE;
  return template
    .evaluate()
    .setTitle(APP_CONFIG.APP_TITLE + ' | QMPM Safety')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Optional JSON webhook endpoint for external integrations (POST).
 */
function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const action = body.action || 'create';

    if (action === 'create') {
      const created = createRecord(body.data || body);
      return jsonResponse_({ ok: true, data: created });
    }
    if (action === 'update') {
      const updated = updateRecord(body.data || body);
      return jsonResponse_({ ok: true, data: updated });
    }
    if (action === 'delete') {
      const result = deleteRecord(body.id);
      return jsonResponse_({ ok: true, data: result });
    }
    return jsonResponse_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

/**
 * Include HTML partial files (Styles.html, AppScript.html) inside Index.html.
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Run this once manually from the Apps Script Editor to initialize Sheets & Drive Folder.
 */
function setupDatabase() {
  const ctx = ensureDatabase_();
  return {
    ok: true,
    spreadsheetId: ctx.spreadsheet.getId(),
    spreadsheetUrl: ctx.spreadsheet.getUrl(),
    folderId: ctx.folder.getId(),
    folderUrl: ctx.folder.getUrl()
  };
}

/**
 * Fetch initial payload for the Mobile/Web UI.
 */
function getInitialData() {
  const ctx = ensureDatabase_();
  const records = readAllRecords_(ctx.recordsSheet);
  const config = readConfig_(ctx.configSheet);
  const stats = buildStats_(records);

  let userEmail = '';
  try {
    userEmail = Session.getActiveUser().getEmail() || '';
  } catch (e) {
    userEmail = '';
  }

  return {
    records: records,
    config: config,
    stats: stats,
    spreadsheetUrl: ctx.spreadsheet.getUrl(),
    folderUrl: ctx.folder.getUrl(),
    userEmail: userEmail
  };
}

/**
 * Return filtered safety records.
 */
function listRecords(filters) {
  const ctx = ensureDatabase_();
  const all = readAllRecords_(ctx.recordsSheet);
  const filtered = filterRecords_(all, filters || {});
  return {
    records: filtered,
    stats: buildStats_(filtered)
  };
}

/**
 * Create a new safety record and optionally save an uploaded image to Google Drive.
 */
function createRecord(payload) {
  if (!payload || !String(payload.title || '').trim()) {
    throw new Error('กรุณาระบุหัวข้อกิจกรรม / เรื่องที่พบ');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ctx = ensureDatabase_();
    const now = new Date();
    const id = generateRecordId_(now);
    const activityDate = normalizeDateString_(payload.activityDate, now);
    const monthYear = activityDate.slice(0, 7);

    let fileInfo = { fileId: '', imageUrl: '', thumbnailUrl: '' };
    if (payload.imageBase64) {
      fileInfo = saveImageToDrive_(
        ctx.folder,
        id,
        payload.imageBase64,
        payload.imageName,
        payload.imageMimeType
      );
    }

    const rowObj = {
      ID: id,
      CreatedAt: Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss'),
      ActivityDate: activityDate,
      MonthYear: monthYear,
      Department: cleanText_(payload.department || APP_CONFIG.DEFAULT_DEPARTMENTS[0]),
      Location: cleanText_(payload.location || ''),
      Category: cleanText_(payload.category || APP_CONFIG.DEFAULT_CATEGORIES[0]),
      Title: cleanText_(payload.title),
      Description: cleanText_(payload.description || ''),
      ActionTaken: cleanText_(payload.actionTaken || ''),
      ReporterName: cleanText_(payload.reporterName || ''),
      Status: cleanText_(payload.status || 'Open'),
      ImageFileId: fileInfo.fileId,
      ImageUrl: fileInfo.imageUrl,
      ThumbnailUrl: fileInfo.thumbnailUrl
    };

    const rowValues = APP_CONFIG.HEADERS.map(function (h) {
      return escapeSheetFormula_(rowObj[h]);
    });
    ctx.recordsSheet.appendRow(rowValues);

    return rowObj;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Update an existing safety record by ID.
 */
function updateRecord(payload) {
  if (!payload || !payload.id) {
    throw new Error('ไม่พบรหัสรายการ (ID)');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ctx = ensureDatabase_();
    const sheet = ctx.recordsSheet;
    const rowIndex = findRowIndexById_(sheet, payload.id);
    if (rowIndex === -1) {
      throw new Error('ไม่พบรายการรหัส ' + payload.id);
    }

    const existingValues = sheet.getRange(rowIndex, 1, 1, APP_CONFIG.HEADERS.length).getValues()[0];
    const current = rowToObject_(existingValues);

    let fileInfo = {
      fileId: current.ImageFileId,
      imageUrl: current.ImageUrl,
      thumbnailUrl: current.ThumbnailUrl
    };

    if (payload.imageBase64) {
      fileInfo = saveImageToDrive_(
        ctx.folder,
        current.ID,
        payload.imageBase64,
        payload.imageName,
        payload.imageMimeType
      );
    }

    const activityDate = payload.activityDate
      ? normalizeDateString_(payload.activityDate, new Date())
      : current.ActivityDate;

    const updatedObj = {
      ID: current.ID,
      CreatedAt: current.CreatedAt,
      ActivityDate: activityDate,
      MonthYear: activityDate ? activityDate.slice(0, 7) : current.MonthYear,
      Department: payload.department !== undefined ? cleanText_(payload.department) : current.Department,
      Location: payload.location !== undefined ? cleanText_(payload.location) : current.Location,
      Category: payload.category !== undefined ? cleanText_(payload.category) : current.Category,
      Title: payload.title !== undefined ? cleanText_(payload.title) : current.Title,
      Description: payload.description !== undefined ? cleanText_(payload.description) : current.Description,
      ActionTaken: payload.actionTaken !== undefined ? cleanText_(payload.actionTaken) : current.ActionTaken,
      ReporterName: payload.reporterName !== undefined ? cleanText_(payload.reporterName) : current.ReporterName,
      Status: payload.status !== undefined ? cleanText_(payload.status) : current.Status,
      ImageFileId: fileInfo.fileId,
      ImageUrl: fileInfo.imageUrl,
      ThumbnailUrl: fileInfo.thumbnailUrl
    };

    const rowValues = APP_CONFIG.HEADERS.map(function (h) {
      return escapeSheetFormula_(updatedObj[h]);
    });
    sheet.getRange(rowIndex, 1, 1, APP_CONFIG.HEADERS.length).setValues([rowValues]);

    return updatedObj;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Delete a record by ID (and move its Drive image to trash if present).
 */
function deleteRecord(id) {
  if (!id) {
    throw new Error('ไม่พบรหัสรายการ (ID)');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ctx = ensureDatabase_();
    const sheet = ctx.recordsSheet;
    const rowIndex = findRowIndexById_(sheet, id);
    if (rowIndex === -1) {
      throw new Error('ไม่พบรายการรหัส ' + id);
    }

    const existingValues = sheet.getRange(rowIndex, 1, 1, APP_CONFIG.HEADERS.length).getValues()[0];
    const current = rowToObject_(existingValues);

    if (current.ImageFileId) {
      try {
        DriveApp.getFileById(current.ImageFileId).setTrashed(true);
      } catch (e) {
        // Ignore if file already deleted or inaccessible
      }
    }

    sheet.deleteRow(rowIndex);
    return { deletedId: id };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Fallback image loader returning a base64 Data URL for restricted Drive domains.
 */
function getImageDataUrl(fileId) {
  if (!fileId) return '';
  try {
    const file = DriveApp.getFileById(fileId);
    const blob = file.getBlob();
    const contentType = blob.getContentType() || 'image/jpeg';
    const b64 = Utilities.base64Encode(blob.getBytes());
    return 'data:' + contentType + ';base64,' + b64;
  } catch (e) {
    return '';
  }
}

/**
 * Export filtered records as CSV text (UTF-8 with BOM for Excel).
 */
function exportRecordsCsv(filters) {
  const res = listRecords(filters || {});
  const lines = [APP_CONFIG.HEADERS.join(',')];

  res.records.forEach(function (rec) {
    const row = APP_CONFIG.HEADERS.map(function (h) {
      const val = String(rec[h] === undefined || rec[h] === null ? '' : rec[h]);
      return '"' + val.replace(/"/g, '""') + '"';
    });
    lines.push(row.join(','));
  });

  return '\uFEFF' + lines.join('\r\n');
}

/* ==========================================================================
   Internal Helpers
   ========================================================================== */

function handleJsonGet_(params) {
  const action = params.action || 'list';
  try {
    if (action === 'health') {
      return jsonResponse_({ ok: true, app: APP_CONFIG.APP_TITLE });
    }
    if (action === 'list') {
      const result = listRecords({
        monthYear: params.monthYear || '',
        department: params.department || '',
        category: params.category || '',
        status: params.status || '',
        search: params.search || ''
      });
      return jsonResponse_({ ok: true, records: result.records, stats: result.stats });
    }
    return jsonResponse_({ ok: false, error: 'Unsupported action' });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureDatabase_() {
  const props = PropertiesService.getScriptProperties();

  // 1. Resolve or create Spreadsheet
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    const savedId = props.getProperty(APP_CONFIG.PROP_SPREADSHEET_ID);
    if (savedId) {
      try {
        ss = SpreadsheetApp.openById(savedId);
      } catch (e) {
        ss = null;
      }
    }
  }
  if (!ss) {
    const files = DriveApp.getFilesByName(APP_CONFIG.SPREADSHEET_NAME);
    if (files.hasNext()) {
      ss = SpreadsheetApp.open(files.next());
    } else {
      ss = SpreadsheetApp.create(APP_CONFIG.SPREADSHEET_NAME);
    }
  }
  props.setProperty(APP_CONFIG.PROP_SPREADSHEET_ID, ss.getId());

  // 2. Ensure Records Sheet
  let recordsSheet = ss.getSheetByName(APP_CONFIG.RECORDS_SHEET);
  if (!recordsSheet) {
    recordsSheet = ss.insertSheet(APP_CONFIG.RECORDS_SHEET);
    recordsSheet.getRange(1, 1, 1, APP_CONFIG.HEADERS.length)
      .setValues([APP_CONFIG.HEADERS])
      .setFontWeight('bold')
      .setBackground('#0f766e')
      .setFontColor('#ffffff');
    recordsSheet.setFrozenRows(1);
  } else if (recordsSheet.getLastRow() === 0) {
    recordsSheet.getRange(1, 1, 1, APP_CONFIG.HEADERS.length)
      .setValues([APP_CONFIG.HEADERS])
      .setFontWeight('bold')
      .setBackground('#0f766e')
      .setFontColor('#ffffff');
    recordsSheet.setFrozenRows(1);
  }

  // 3. Ensure Master Config Sheet
  let configSheet = ss.getSheetByName(APP_CONFIG.CONFIG_SHEET);
  if (!configSheet) {
    configSheet = ss.insertSheet(APP_CONFIG.CONFIG_SHEET);
    seedConfigSheet_(configSheet);
  }

  // 4. Remove default empty Sheet1 if unused
  const defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
    try {
      ss.deleteSheet(defaultSheet);
    } catch (e) {
      // Ignore
    }
  }

  // 5. Resolve or create Drive Folder for images
  let folder = null;
  const savedFolderId = props.getProperty(APP_CONFIG.PROP_FOLDER_ID);
  if (savedFolderId) {
    try {
      folder = DriveApp.getFolderById(savedFolderId);
      if (folder.isTrashed()) folder = null;
    } catch (e) {
      folder = null;
    }
  }
  if (!folder) {
    const folders = DriveApp.getFoldersByName(APP_CONFIG.DRIVE_FOLDER_NAME);
    if (folders.hasNext()) {
      folder = folders.next();
    } else {
      folder = DriveApp.createFolder(APP_CONFIG.DRIVE_FOLDER_NAME);
    }
    props.setProperty(APP_CONFIG.PROP_FOLDER_ID, folder.getId());
  }

  return {
    spreadsheet: ss,
    recordsSheet: recordsSheet,
    configSheet: configSheet,
    folder: folder
  };
}

function seedConfigSheet_(sheet) {
  sheet.getRange(1, 1, 1, 3)
    .setValues([['Departments', 'Categories', 'Statuses']])
    .setFontWeight('bold')
    .setBackground('#1e293b')
    .setFontColor('#ffffff');
  sheet.setFrozenRows(1);

  const maxLen = Math.max(
    APP_CONFIG.DEFAULT_DEPARTMENTS.length,
    APP_CONFIG.DEFAULT_CATEGORIES.length,
    APP_CONFIG.DEFAULT_STATUSES.length
  );

  const rows = [];
  for (let i = 0; i < maxLen; i++) {
    rows.push([
      APP_CONFIG.DEFAULT_DEPARTMENTS[i] || '',
      APP_CONFIG.DEFAULT_CATEGORIES[i] || '',
      APP_CONFIG.DEFAULT_STATUSES[i] || ''
    ]);
  }
  sheet.getRange(2, 1, rows.length, 3).setValues(rows);
}

function readConfig_(configSheet) {
  const lastRow = configSheet.getLastRow();
  if (lastRow < 2) {
    return {
      departments: APP_CONFIG.DEFAULT_DEPARTMENTS,
      categories: APP_CONFIG.DEFAULT_CATEGORIES,
      statuses: APP_CONFIG.DEFAULT_STATUSES
    };
  }
  const values = configSheet.getRange(2, 1, lastRow - 1, 3).getValues();
  const departments = [];
  const categories = [];
  const statuses = [];

  values.forEach(function (r) {
    if (String(r[0] || '').trim()) departments.push(String(r[0]).trim());
    if (String(r[1] || '').trim()) categories.push(String(r[1]).trim());
    if (String(r[2] || '').trim()) statuses.push(String(r[2]).trim());
  });

  return {
    departments: departments.length ? departments : APP_CONFIG.DEFAULT_DEPARTMENTS,
    categories: categories.length ? categories : APP_CONFIG.DEFAULT_CATEGORIES,
    statuses: statuses.length ? statuses : APP_CONFIG.DEFAULT_STATUSES
  };
}

function readAllRecords_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const values = sheet.getRange(2, 1, lastRow - 1, APP_CONFIG.HEADERS.length).getValues();
  const records = [];
  for (let i = values.length - 1; i >= 0; i--) {
    const row = values[i];
    if (!String(row[0] || '').trim()) continue;
    records.push(rowToObject_(row));
  }
  return records;
}

function rowToObject_(row) {
  const obj = {};
  APP_CONFIG.HEADERS.forEach(function (h, idx) {
    const val = row[idx];
    if (val instanceof Date) {
      if (h === 'ActivityDate') {
        obj[h] = Utilities.formatDate(val, 'Asia/Bangkok', 'yyyy-MM-dd');
      } else {
        obj[h] = Utilities.formatDate(val, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
      }
    } else {
      obj[h] = val === undefined || val === null ? '' : String(val);
    }
  });
  return obj;
}

function findRowIndexById_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) {
      return i + 2;
    }
  }
  return -1;
}

function filterRecords_(records, filters) {
  const search = String(filters.search || '').trim().toLowerCase();
  const monthYear = String(filters.monthYear || '').trim();
  const department = String(filters.department || '').trim();
  const category = String(filters.category || '').trim();
  const status = String(filters.status || '').trim();

  return records.filter(function (rec) {
    if (monthYear && rec.MonthYear !== monthYear) return false;
    if (department && rec.Department !== department) return false;
    if (category && rec.Category !== category) return false;
    if (status && rec.Status !== status) return false;
    if (search) {
      const hay = [
        rec.ID,
        rec.Title,
        rec.Description,
        rec.ActionTaken,
        rec.Department,
        rec.Location,
        rec.Category,
        rec.ReporterName
      ].join(' ').toLowerCase();
      if (hay.indexOf(search) === -1) return false;
    }
    return true;
  });
}

function buildStats_(records) {
  const byStatus = { Open: 0, 'In Progress': 0, Closed: 0 };
  const byDepartment = {};
  const byCategory = {};
  const monthsSet = {};

  records.forEach(function (r) {
    const st = r.Status || 'Open';
    byStatus[st] = (byStatus[st] || 0) + 1;

    const dept = r.Department || 'Unspecified';
    byDepartment[dept] = (byDepartment[dept] || 0) + 1;

    const cat = r.Category || 'Unspecified';
    byCategory[cat] = (byCategory[cat] || 0) + 1;

    if (r.MonthYear) monthsSet[r.MonthYear] = true;
  });

  const months = Object.keys(monthsSet).sort().reverse();
  return {
    total: records.length,
    open: byStatus['Open'] || 0,
    inProgress: byStatus['In Progress'] || 0,
    closed: byStatus['Closed'] || 0,
    withImages: records.filter(function (r) { return Boolean(r.ImageFileId || r.ImageUrl); }).length,
    byDepartment: byDepartment,
    byCategory: byCategory,
    months: months
  };
}

function saveImageToDrive_(folder, recordId, base64Input, fileName, mimeType) {
  let cleanBase64 = String(base64Input || '');
  let detectedMime = mimeType || 'image/jpeg';

  const match = cleanBase64.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    detectedMime = match[1];
    cleanBase64 = match[2];
  }

  const ext = detectedMime.indexOf('png') !== -1 ? 'png' : 'jpg';
  const safeName = recordId + '_' + String(fileName || ('safety.' + ext)).replace(/[^a-zA-Z0-9._-]/g, '_');
  const bytes = Utilities.base64Decode(cleanBase64);
  const blob = Utilities.newBlob(bytes, detectedMime, safeName);
  const file = folder.createFile(blob);

  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    // Domain policy may disallow public link sharing; UI will use getImageDataUrl fallback.
  }

  const fileId = file.getId();
  return {
    fileId: fileId,
    imageUrl: 'https://drive.google.com/file/d/' + fileId + '/view',
    thumbnailUrl: 'https://lh3.googleusercontent.com/d/' + fileId + '=w1000'
  };
}

function generateRecordId_(dateObj) {
  const stamp = Utilities.formatDate(dateObj, 'Asia/Bangkok', 'yyyyMMdd-HHmmss');
  const rand = Math.floor(100 + Math.random() * 900);
  return 'SAF-' + stamp + '-' + rand;
}

function normalizeDateString_(dateStr, fallbackDate) {
  const s = String(dateStr || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return Utilities.formatDate(fallbackDate || new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
}

function cleanText_(val) {
  return String(val === undefined || val === null ? '' : val).trim();
}

function escapeSheetFormula_(val) {
  const str = String(val === undefined || val === null ? '' : val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}
