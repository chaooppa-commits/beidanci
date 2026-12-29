/**
 * 词根记忆应用 Google Apps Script
 *
 * 部署前：
 * 1. 打开你的 Google Sheets。
 * 2. 扩展程序 -> Apps Script。
 * 3. 把本文件全部内容粘贴到 Code.gs。
 * 4. 确认 Roots 表包含以下列：
 *    root_no, root, root_meaning, imagery, image_url, image_file_id,
 *    image_status, updated_at
 * 5. 确认 Words 表包含前端需要的字段。
 * 6. 部署为 Web App：
 *    - 执行身份：我
 *    - 访问权限：任何人
 * 7. 重新部署并复制新的 /exec 地址。
 */

var CONFIG = {
  rootsSheet: 'Roots',
  wordsSheet: 'Words',
  imageFolderId: '1iMXoka7v9Q2fLXf6OBpjBYqdL1girBwH',
  maxImageBytes: 5 * 1024 * 1024,
  webAppUrl: 'https://script.google.com/macros/s/AKfycbwDhVp0PtAz6jMCQ36Ve4-7t0bIJ4aP6SzKr0loBdNovfYjBNeRUz5jBVhFHkA2i5h4SQ/exec'
};

function doGet(e) {
  try {
    var type = String((e && e.parameter && e.parameter.type) || 'all').toLowerCase();

    if (type === 'image') {
      return serveImage(e);
    }

    if (type === 'roots') {
      return jsonResponse({ ok: true, roots: readSheetObjects(CONFIG.rootsSheet) });
    }

    if (type === 'words') {
      return jsonResponse({ ok: true, words: readSheetObjects(CONFIG.wordsSheet) });
    }

    return jsonResponse({
      ok: true,
      roots: readSheetObjects(CONFIG.rootsSheet),
      words: readSheetObjects(CONFIG.wordsSheet)
    });
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message || String(error) });
  }
}

function doPost(e) {
  try {
    var payload = parsePostPayload(e);
    var action = String(payload.action || '').toLowerCase();

    if (action === 'saveimagery') {
      return jsonResponse(saveImagery(payload));
    }

    if (action === 'uploadimage') {
      return jsonResponse(uploadImage(payload));
    }

    if (action === 'deleteimage') {
      return jsonResponse(deleteImage(payload));
    }

    return jsonResponse({ ok: false, error: '未知 action：' + action });
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message || String(error) });
  }
}

function parsePostPayload(e) {
  if (!e || !e.postData || !e.postData.contents) return {};
  var raw = e.postData.contents;
  try {
    return JSON.parse(raw);
  } catch (error) {
    return { raw: raw };
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function readSheetObjects(sheetName) {
  var sheet = getSheet(sheetName);
  var values = sheet.getDataRange().getValues();
  if (!values.length) return [];

  var headers = values[0].map(function (header) {
    return String(header || '').trim();
  });

  return values.slice(1).map(function (row) {
    var obj = {};
    headers.forEach(function (header, index) {
      if (!header) return;
      var value = row[index];
      if (value instanceof Date) {
        value = Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
      }
      obj[header] = value === null || value === undefined ? '' : String(value);
    });
    return obj;
  }).filter(function (obj) {
    return Object.keys(obj).some(function (key) {
      return String(obj[key]).trim() !== '';
    });
  });
}

function getSheet(sheetName) {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(sheetName);
  }
  return sheet;
}

function normalizeRootNo(value) {
  var text = String(value || '').trim();
  var match = text.match(/\d+/);
  if (!match) return text;
  return ('000' + match[0]).slice(-3);
}

function findRootRow(sheet, rootNo) {
  var values = sheet.getDataRange().getValues();
  if (!values.length) return -1;

  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var rootIndex = headers.indexOf('root_no');
  if (rootIndex < 0) throw new Error('Roots 表缺少 root_no 列');

  var normalized = normalizeRootNo(rootNo);
  for (var i = 1; i < values.length; i++) {
    if (normalizeRootNo(values[i][rootIndex]) === normalized) {
      return i + 1;
    }
  }
  return -1;
}

function ensureRootColumns(sheet) {
  var required = [
    'root_no', 'root', 'root_meaning', 'imagery',
    'image_url', 'image_file_id', 'image_status', 'updated_at'
  ];
  var values = sheet.getDataRange().getValues();
  var headers = values.length ? values[0] : [];
  var changed = false;

  required.forEach(function (name) {
    if (headers.indexOf(name) < 0) {
      headers.push(name);
      changed = true;
    }
  });

  if (changed) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return headers;
}

function updateRootFields(rootNo, fields) {
  var sheet = getSheet(CONFIG.rootsSheet);
  ensureRootColumns(sheet);
  var row = findRootRow(sheet, rootNo);
  if (row < 0) {
    throw new Error('Roots 表中找不到 root_no：' + rootNo);
  }

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var updates = [];
  var columns = [];

  Object.keys(fields).forEach(function (key) {
    var col = headers.indexOf(key) + 1;
    if (col > 0) {
      columns.push(col);
      updates.push([fields[key]]);
    }
  });

  columns.forEach(function (col, index) {
    sheet.getRange(row, col).setValue(updates[index][0]);
  });
  return row;
}

function saveImagery(payload) {
  var rootNo = normalizeRootNo(payload.root_no || payload.rootNo);
  if (!rootNo) return { ok: false, error: '缺少 root_no' };

  var imagery = String(payload.imagery || '').trim();
  updateRootFields(rootNo, {
    imagery: imagery,
    updated_at: nowText()
  });

  return { ok: true, root_no: rootNo, imagery: imagery };
}

function uploadImage(payload) {
  var rootNo = normalizeRootNo(payload.root_no || payload.rootNo);
  if (!rootNo) return { ok: false, error: '缺少 root_no' };

  var dataUrl = String(payload.data_url || payload.dataUrl || '');
  var match = dataUrl.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return { ok: false, error: '图片必须是 data:image/...;base64,... 格式' };
  }

  var extension = normalizeImageExtension(match[1]);
  var base64 = match[2];
  var bytes = Utilities.base64Decode(base64);
  if (bytes.length > CONFIG.maxImageBytes) {
    return { ok: false, error: '图片超过 5 MB，请先压缩' };
  }

  var folder = DriveApp.getFolderById(CONFIG.imageFolderId);
  var fileName = rootNo + '-' + safeFileName(payload.root || 'root') + '.' + extension;

  var oldFileId = getCurrentImageFileId(rootNo);
  var blob = Utilities.newBlob(bytes, 'image/' + extension, fileName);
  var file = folder.createFile(blob);

  if (oldFileId) {
    try {
      DriveApp.getFileById(oldFileId).setTrashed(true);
    } catch (error) {
      // 旧文件删除失败不影响新图保存。
    }
  }

  var imageUrl = buildImageUrl(file.getId());
  updateRootFields(rootNo, {
    image_url: imageUrl,
    image_file_id: file.getId(),
    image_status: 'ready',
    updated_at: nowText()
  });

  return {
    ok: true,
    root_no: rootNo,
    image_file_id: file.getId(),
    image_url: imageUrl
  };
}

function deleteImage(payload) {
  var rootNo = normalizeRootNo(payload.root_no || payload.rootNo);
  if (!rootNo) return { ok: false, error: '缺少 root_no' };

  var fileId = getCurrentImageFileId(rootNo);
  if (fileId) {
    try {
      DriveApp.getFileById(fileId).setTrashed(true);
    } catch (error) {
      // 文件可能已经被删除。
    }
  }

  updateRootFields(rootNo, {
    image_url: '',
    image_file_id: '',
    image_status: 'deleted',
    updated_at: nowText()
  });

  return { ok: true, root_no: rootNo };
}

function serveImage(e) {
  var rootNo = normalizeRootNo(e.parameter.root_no || e.parameter.rootNo);
  var fileId = String(e.parameter.file_id || '').trim();

  if (!fileId && rootNo) {
    fileId = getCurrentImageFileId(rootNo);
  }

  if (!fileId) {
    return imageNotFound();
  }

  try {
    var file = DriveApp.getFileById(fileId);
    var blob = file.getBlob();
    return ContentService
      .createImageOutput(blob)
      .setMimeType(blob.getContentType());
  } catch (error) {
    return imageNotFound();
  }
}

function imageNotFound() {
  return ContentService
    .createTextOutput('Image not found')
    .setMimeType(ContentService.MimeType.TEXT)
    .setStatusCode(404);
}

function getCurrentImageFileId(rootNo) {
  var sheet = getSheet(CONFIG.rootsSheet);
  var row = findRootRow(sheet, rootNo);
  if (row < 0) return '';

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var col = headers.indexOf('image_file_id') + 1;
  if (col <= 0) return '';
  return String(sheet.getRange(row, col).getValue() || '').trim();
}

function buildImageUrl(fileId) {
  var base = CONFIG.webAppUrl ||
    'https://script.google.com/macros/s/' + getDeploymentId() + '/exec';
  return base + '?type=image&file_id=' + encodeURIComponent(fileId);
}

function getDeploymentId() {
  try {
    var url = ScriptApp.getService().getUrl();
    var match = String(url).match(/\/macros\/s\/([^/]+)\//);
    if (match) return match[1];
  } catch (error) {
    // 本地调试时可能取不到部署 URL。
  }
  return '';
}

function normalizeImageExtension(type) {
  var value = String(type || 'jpeg').toLowerCase();
  if (value === 'jpeg') return 'jpg';
  if (value === 'svg+xml') return 'svg';
  return value.replace(/[^a-z0-9]/g, '') || 'jpg';
}

function safeFileName(value) {
  return String(value || 'root')
    .toLowerCase()
    .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'root';
}

function nowText() {
  return Utilities.formatDate(
    new Date(),
    Session.getScriptTimeZone(),
    'yyyy-MM-dd HH:mm:ss'
  );
}
