function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var folderName = payload.folderName || "LensaLink Pro Uploads";
    var filename = payload.filename || ("photo_" + new Date().getTime() + ".jpg");
    var mimeType = payload.mimeType || "image/jpeg";
    var bytes = Utilities.base64Decode(payload.data);
    var blob = Utilities.newBlob(bytes, mimeType, filename);

    var folders = DriveApp.getFoldersByName(folderName);
    var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    var file = folder.createFile(blob);
    return ContentService
      .createTextOutput(JSON.stringify({
        ok: true,
        fileId: file.getId(),
        fileUrl: file.getUrl(),
        folderId: folder.getId(),
        folderUrl: folder.getUrl()
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
