// A file picked on Android (Google Drive, « Fichiers », Téléchargements) is often a handle to a content
// provider. Chrome refuses to send such a File as a request body (net::ERR_UPLOAD_FILE_CHANGED): the
// request fails at once, before any byte reaches the server, and the app shows « Problème de connexion ».
// Reading the bytes first and sending a plain in-memory Blob avoids it. Images are already re-encoded
// (so already in memory); this is for files sent as they are (PDF, Word, …).
export async function fileInMemory(file, type) {
  const bytes = await file.arrayBuffer();
  return new Blob([bytes], { type: type || file.type || "application/octet-stream" });
}
