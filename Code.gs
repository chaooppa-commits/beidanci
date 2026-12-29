/**
 * 词根记忆应用 Google Apps Script
 *
 * 部署前：
 * 1. 打开你的 Google Sheets。
 * 2. 扩展程序 -> Apps Script。
 * 3. 把本文件全部内容粘贴到 Code.gs。
 * 4. 确认 Roots 表包含以下列：
 *    root_no, root, root_meaning, imagery, image_url, image_file_id,
 *    audio_url, audio_file_id, audio_status, image_status, updated_at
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
  audioFolderId: '1fNulgaDbVvCmqY10QWrovLlKAtOjkOPW',
  maxImageBytes: 5 * 1024 * 1024,
  webAppUrl: 'https://script.google.com/macros/s/AKfycbwDhVp0PtAz6jMCQ36Ve4-7t0bIJ4aP6SzKr0loBdNovfYjBNeRUz5jBVhFHkA2i5h4SQ/exec',
  diagnosticFileId: '12iX6AO8Jun-eX4IJIM1yW3vJWcBUoidK',
  diagnosticRootNo: '005'
};

function listImageFiles() {
  var folder = DriveApp.getFolderById(CONFIG.imageFolderId);
  var files = folder.getFiles();
  while (files.hasNext()) {
    var file = files.next();
    console.log(
      file.getName() +
      ' | ' + file.getId() +
      ' | ' + file.getMimeType() +
      ' | ' + file.getSize() +
      ' | trashed=' + file.isTrashed()
    );
  }
}

function diagnoseDriveAccess() {
  var result = {
    ok: false,
    scriptUser: '',
    folder: null,
    file: null,
    blob: null,
    errors: []
  };

  try {
    result.scriptUser = Session.getActiveUser().getEmail();
  } catch (error) {
    result.errors.push('获取当前脚本用户失败：' + error.message);
  }

  try {
    var folder = DriveApp.getFolderById(CONFIG.imageFolderId);
    result.folder = {
      id: folder.getId(),
      name: folder.getName(),
      access: folder.getAccess(),
      owner: folder.getOwner().getEmail(),
      parents: folder.getParents().map(function (parent) {
        return { id: parent.getId(), name: parent.getName() };
      })
    };

    var files = folder.getFiles();
    var fileCount = 0;
    var sampleFiles = [];
    while (files.hasNext()) {
      var item = files.next();
      fileCount++;
      if (sampleFiles.length < 20) {
        sampleFiles.push({
          id: item.getId(),
          name: item.getName(),
          mimeType: item.getMimeType(),
          size: item.getSize(),
          trashed: item.isTrashed(),
          access: item.getAccess(),
          owner: item.getOwner().getEmail()
        });
      }
    }
    result.folder.fileCount = fileCount;
    result.folder.sampleFiles = sampleFiles;
  } catch (error) {
    result.errors.push('读取文件夹失败：' + error.message);
  }

  try {
    var fileId = CONFIG.diagnosticFileId;
    var file = DriveApp.getFileById(fileId);
    result.file = {
      id: file.getId(),
      name: file.getName(),
      mimeType: file.getMimeType(),
      size: file.getSize(),
      trashed: file.isTrashed(),
      access: file.getAccess(),
      owner: file.getOwner().getEmail(),
      parents: file.getParents().map(function (parent) {
        return { id: parent.getId(), name: parent.getName() };
      })
    };

    var blob = file.getBlob();
    result.blob = {
      contentType: blob.getContentType(),
      bytes: blob.getBytes().length
    };
  } catch (error) {
    result.errors.push('DriveApp 读取文件或 Blob 失败：' + error.message);
  }

  try {
    var driveFile = Drive.Files.get(CONFIG.diagnosticFileId, {
      fields: 'id,name,mimeType,size,trashed,owners(emailAddress),parents,webViewLink'
    });
    result.driveApi = {
      id: driveFile.id,
      name: driveFile.name,
      mimeType: driveFile.mimeType,
      size: driveFile.size,
      trashed: driveFile.trashed,
      owners: driveFile.owners,
      parents: driveFile.parents,
      webViewLink: driveFile.webViewLink
    };
  } catch (error) {
    result.errors.push('Drive API 读取文件失败：' + error.message);
  }

  try {
    var sheet = getSheet(CONFIG.rootsSheet);
    var row = findRootRow(sheet, CONFIG.diagnosticRootNo);
    if (row < 0) {
      result.sheetRecord = { found: false, rootNo: CONFIG.diagnosticRootNo };
    } else {
      var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      var values = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getValues()[0];
      var record = {};
      headers.forEach(function (header, index) {
        record[String(header || '').trim()] = values[index];
      });
      result.sheetRecord = { found: true, row: row, record: record };
    }
  } catch (error) {
    result.errors.push('读取 Roots 表记录失败：' + error.message);
  }

  result.ok = result.errors.length === 0 && !!result.file && !!result.blob;
  console.log(JSON.stringify(result, null, 2));
  return result;
}

function doGet(e) {
  try {
    var type = String((e && e.parameter && e.parameter.type) || 'all').toLowerCase();

    if (type === 'diagnose') {
      return jsonResponse(diagnoseDriveAccess());
    }

    if (type === 'image') {
      return serveImage(e);
    }

    if (type === 'audio') {
      return serveAudio(e);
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
    'image_url', 'image_file_id', 'audio_url', 'audio_file_id',
    'audio_status', 'image_status', 'updated_at'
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
    var contentType = blob.getContentType();
    if (!contentType || contentType === 'image/jpg') {
      contentType = 'image/jpeg';
    }
    var base64 = Utilities.base64Encode(blob.getBytes());
    var dataUri = 'data:' + contentType + ';base64,' + base64;
    return ContentService
      .createTextOutput(dataUri)
      .setMimeType(ContentService.MimeType.TEXT);
  } catch (error) {
    return ContentService
      .createTextOutput('Image read error: ' + error.message)
      .setMimeType(ContentService.MimeType.TEXT);
  }
}

function imageNotFound() {
  return ContentService
    .createTextOutput('Image not found')
    .setMimeType(ContentService.MimeType.TEXT);
}

function serveAudio(e) {
  var rootNo = normalizeRootNo(e.parameter.root_no || e.parameter.rootNo);
  var fileId = String(e.parameter.file_id || '').trim();

  if (!fileId && rootNo) {
    fileId = getCurrentAudioFileId(rootNo);
  }

  if (!fileId && rootNo && CONFIG.audioFolderId) {
    fileId = findAudioFileInFolder(rootNo);
  }

  if (!fileId) {
    return audioTextResponse('Audio not found', 404);
  }

  try {
    var file = DriveApp.getFileById(fileId);
    var blob = file.getBlob();
    var bytes = blob.getBytes();
    var contentType = blob.getContentType() || 'audio/mpeg';
    var range = parseAudioRange(e.headers && e.headers.Range, bytes.length);

    if (range) {
      var start = range.start;
      var end = range.end;
      var slice = bytes.slice(start, end + 1);
      var output = ContentService
        .createTextOutput(slice)
        .setMimeType(contentType);
      output.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + bytes.length);
      output.setHeader('Accept-Ranges', 'bytes');
      output.setHeader('Content-Length', String(slice.length));
      output.setHeader('Cache-Control', 'public, max-age=3600');
      return output;
    }

    var fullOutput = ContentService
      .createTextOutput(bytes)
      .setMimeType(contentType);
    fullOutput.setHeader('Accept-Ranges', 'bytes');
    fullOutput.setHeader('Content-Length', String(bytes.length));
    fullOutput.setHeader('Cache-Control', 'public, max-age=3600');
    return fullOutput;
  } catch (error) {
    return audioTextResponse('Audio read error: ' + error.message, 500);
  }
}

function parseAudioRange(rangeHeader, totalSize) {
  if (!rangeHeader) return null;
  var match = String(rangeHeader).match(/bytes=(\d*)-(\d*)/i);
  if (!match) return null;

  var startText = match[1];
  var endText = match[2];
  var start;
  var end;

  if (startText === '' && endText !== '') {
    var suffixLength = parseInt(endText, 10);
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    start = parseInt(startText, 10);
    end = endText === '' ? totalSize - 1 : parseInt(endText, 10);
  }

  if (isNaN(start) || isNaN(end) || start < 0 || start >= totalSize) {
    return null;
  }
  end = Math.min(end, totalSize - 1);
  return { start: start, end: end };
}

function audioTextResponse(message, statusCode) {
  var response = ContentService
    .createTextOutput(message)
    .setMimeType(ContentService.MimeType.TEXT);
  response.setHeader('X-Audio-Status', String(statusCode));
  return response;
}


/**
 * 自动扫描音频文件夹并回填 Roots 表。
 *
 * 使用方法：
 * 1. 把 CONFIG.audioFolderId 改成 root-memory-audio 文件夹 ID。
 * 2. 先运行 previewAudioMapping()，确认匹配结果。
 * 3. 再运行 syncAudioFilesToSheet() 写入表格。
 *
 * 文件名规则：
 * 001_tract.mp3、002_press.mp3、050_lect_leg.mp3
 * 脚本只取文件名开头的三位数字作为 root_no。
 */
function previewAudioMapping() {
  var result = buildAudioMapping(false);
  console.log(JSON.stringify(result, null, 2));
  return result;
}

function syncAudioFilesToSheet() {
  var result = buildAudioMapping(true);
  console.log(JSON.stringify(result, null, 2));
  return result;
}

function buildAudioMapping(writeToSheet) {
  var sheet = getSheet(CONFIG.rootsSheet);
  var headers = ensureRootColumns(sheet);
  var headerIndex = {};
  headers.forEach(function (header, index) {
    headerIndex[String(header || '').trim()] = index;
  });

  ['root_no', 'audio_url', 'audio_file_id', 'audio_status'].forEach(function (name) {
    if (!(name in headerIndex)) {
      throw new Error('Roots 表缺少列：' + name);
    }
  });

  var folder = DriveApp.getFolderById(CONFIG.audioFolderId);
  var files = folder.getFiles();
  var fileMap = {};
  var unmatchedFiles = [];
  var duplicateFiles = [];
  var audioExtensions = /\.(mp3|wav|m4a|aac|ogg|flac|webm)$/i;

  while (files.hasNext()) {
    var file = files.next();
    var name = file.getName();
    if (!audioExtensions.test(name)) continue;

    var match = name.match(/^(\d{3})(?:[_\s-]|$)/);
    if (!match) {
      unmatchedFiles.push({ name: name, id: file.getId() });
      continue;
    }

    var rootNo = match[1];
    if (fileMap[rootNo]) {
      duplicateFiles.push({
        root_no: rootNo,
        files: [
          { name: fileMap[rootNo].name, id: fileMap[rootNo].id },
          { name: name, id: file.getId() }
        ]
      });
    }

    // 同一编号出现多个文件时，保留第一个；重复项会在结果中列出。
    if (!fileMap[rootNo]) {
      fileMap[rootNo] = {
        name: name,
        id: file.getId(),
        size: file.getSize(),
        mimeType: file.getMimeType()
      };
    }
  }

  var values = sheet.getDataRange().getValues();
  var updates = [];
  var matchedRows = [];
  var missingFiles = [];
  var sheetRows = [];

  for (var r = 1; r < values.length; r++) {
    var rowNumber = r + 1;
    var rootNo = normalizeRootNo(values[r][headerIndex.root_no]);
    if (!rootNo) continue;

    sheetRows.push(rootNo);
    var audio = fileMap[rootNo];

    if (!audio) {
      missingFiles.push({ root_no: rootNo, row: rowNumber });
      continue;
    }

    var audioUrl = buildAudioProxyUrl(audio.id);
    matchedRows.push({
      row: rowNumber,
      root_no: rootNo,
      audio_file: audio.name,
      audio_file_id: audio.id,
      audio_url: audioUrl,
      size_bytes: audio.size
    });

    if (writeToSheet) {
      updates.push({
        row: rowNumber,
        audioUrl: audioUrl,
        audioFileId: audio.id,
        audioStatus: 'ready'
      });
    }
  }

  if (writeToSheet && updates.length) {
    updates.forEach(function (item) {
      sheet.getRange(item.row, headerIndex.audio_url + 1).setValue(item.audioUrl);
      sheet.getRange(item.row, headerIndex.audio_file_id + 1).setValue(item.audioFileId);
      sheet.getRange(item.row, headerIndex.audio_status + 1).setValue(item.audioStatus);
    });
  }

  return {
    ok: true,
    writeToSheet: writeToSheet,
    folderName: folder.getName(),
    folderId: folder.getId(),
    scannedAudioCount: Object.keys(fileMap).length,
    matchedCount: matchedRows.length,
    missingCount: missingFiles.length,
    unmatchedFileCount: unmatchedFiles.length,
    duplicateCount: duplicateFiles.length,
    matched: matchedRows,
    missing: missingFiles,
    unmatchedFiles: unmatchedFiles,
    duplicateFiles: duplicateFiles
  };
}

function buildAudioProxyUrl(fileId) {
  var base = CONFIG.webAppUrl ||
    'https://script.google.com/macros/s/' + getDeploymentId() + '/exec';
  return base + '?type=audio&file_id=' + encodeURIComponent(fileId);
}

function getCurrentAudioFileId(rootNo) {
  var sheet = getSheet(CONFIG.rootsSheet);
  var row = findRootRow(sheet, rootNo);
  if (row < 0) return '';

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var col = headers.indexOf('audio_file_id') + 1;
  if (col <= 0) return '';
  return String(sheet.getRange(row, col).getValue() || '').trim();
}

function findAudioFileInFolder(rootNo) {
  if (!CONFIG.audioFolderId) return '';
  var folder = DriveApp.getFolderById(CONFIG.audioFolderId);
  var files = folder.getFiles();
  var normalized = normalizeRootNo(rootNo);
  var audioExtensions = /\.(mp3|wav|m4a|aac|ogg|flac|webm)$/i;
  while (files.hasNext()) {
    var file = files.next();
    var name = file.getName();
    var match = name.match(/^(\d{3})(?:[_\s-]|$)/);
    if (match && match[1] === normalized && audioExtensions.test(name)) {
      return file.getId();
    }
  }
  return '';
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
