
const DB_NAME = "CLOUDNEST_DB";
const DB_VERSION = 2;

const FILES = "files";
const FOLDERS = "folders";
const ACTIVITIES = "activities";

// ---------------- DATABASE ----------------

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      const transaction = event.target.transaction;

      let fileStore;

      if (!db.objectStoreNames.contains(FILES)) {
        fileStore = db.createObjectStore(FILES, {
          keyPath: "id",
        });
      } else {
        fileStore = transaction.objectStore(FILES);
      }

      if (!fileStore.indexNames.contains("userId")) {
        fileStore.createIndex("userId", "userId", {
          unique: false,
        });
      }

      if (!fileStore.indexNames.contains("createdAt")) {
        fileStore.createIndex("createdAt", "createdAt", {
          unique: false,
        });
      }

      if (!fileStore.indexNames.contains("folderId")) {
        fileStore.createIndex("folderId", "folderId", {
          unique: false,
        });
      }

      if (!db.objectStoreNames.contains(FOLDERS)) {
        const folderStore = db.createObjectStore(FOLDERS, {
          keyPath: "id",
        });

        folderStore.createIndex("userId", "userId", {
          unique: false,
        });
      }

      if (!db.objectStoreNames.contains(ACTIVITIES)) {
        const activityStore = db.createObjectStore(ACTIVITIES, {
          keyPath: "id",
        });

        activityStore.createIndex("userId", "userId", {
          unique: false,
        });

        activityStore.createIndex("createdAt", "createdAt", {
          unique: false,
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// ---------------- TRANSACTION HELPER ----------------

async function runTransaction(storeNames, mode, callback) {
  const db = await openDatabase();

  return new Promise((resolve, reject) => {
    let transaction;
    let result;
    let failed = false;

    try {
      transaction = db.transaction(storeNames, mode);

      transaction.oncomplete = () => {
        db.close();

        if (!failed) {
          resolve(result);
        }
      };

      transaction.onerror = () => {
        db.close();
        reject(transaction.error || new Error("Database operation failed."));
      };

      transaction.onabort = () => {
        db.close();
        reject(
          transaction.error ||
          new Error("Database operation was cancelled.")
        );
      };

      const setResult = (value) => {
        result = value;
      };

      const abort = (message) => {
        if (failed) return;

        failed = true;

        try {
          transaction.abort();
        } catch {
          db.close();
          reject(new Error(message));
        }
      };

      callback(transaction, setResult, abort);
    } catch (error) {
      failed = true;

      try {
        transaction?.abort();
      } catch {
        db.close();
        reject(error);
      }

      reject(error);
    }
  });
}

// ---------------- ACTIVITY HISTORY ----------------

export async function logActivity(
  userId,
  action,
  fileName = "",
  fileId = null,
  details = ""
) {
  if (!userId || !action) return null;

  const activity = {
    id: crypto.randomUUID(),
    userId,
    action,
    fileName,
    fileId,
    details,
    createdAt: new Date().toISOString(),
  };

  await runTransaction(ACTIVITIES, "readwrite", (transaction) => {
    transaction.objectStore(ACTIVITIES).add(activity);
  });

  return activity;
}

export async function getActivities(userId) {
  if (!userId) return [];

  const activities = await runTransaction(
    ACTIVITIES,
    "readonly",
    (transaction, setResult) => {
      const request = transaction
        .objectStore(ACTIVITIES)
        .index("userId")
        .getAll(userId);

      request.onsuccess = () => setResult(request.result || []);
    }
  );

  return activities.sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );
}

export async function clearActivityHistory(userId) {
  if (!userId) return false;

  await runTransaction(ACTIVITIES, "readwrite", (transaction) => {
    const store = transaction.objectStore(ACTIVITIES);
    const request = store.index("userId").getAllKeys(userId);

    request.onsuccess = () => {
      request.result.forEach((id) => store.delete(id));
    };
  });

  return true;
}

// ---------------- FILE UPLOAD ----------------

export async function saveFile(userId, file) {
  if (!userId || !file) {
    throw new Error("User and file are required.");
  }

  const fileData = {
    id: crypto.randomUUID(),
    userId,
    name: file.name,
    type: file.type || "application/octet-stream",
    size: file.size,
    createdAt: new Date().toISOString(),
    blob: file,
    isTrashed: false,
    deletedAt: null,
    sharedWith: [],
    folderId: null,
  };

  await runTransaction(FILES, "readwrite", (transaction) => {
    transaction.objectStore(FILES).add(fileData);
  });

  await logActivity(userId, "upload", file.name, fileData.id);

  return fileData;
}

// ---------------- GET FILES ----------------

async function getAllUserFiles(userId) {
  if (!userId) return [];

  return runTransaction(FILES, "readonly", (transaction, setResult) => {
    const request = transaction
      .objectStore(FILES)
      .index("userId")
      .getAll(userId);

    request.onsuccess = () => setResult(request.result || []);
  });
}

export async function getFiles(userId) {
  const files = await getAllUserFiles(userId);

  return files
    .filter((file) => !file.isTrashed)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function getTrashFiles(userId) {
  const files = await getAllUserFiles(userId);

  return files
    .filter((file) => file.isTrashed)
    .sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt));
}

// ---------------- UPDATE FILE ----------------

async function updateFile(userId, fileId, changes) {
  return runTransaction(FILES, "readwrite", (transaction, setResult, abort) => {
    const store = transaction.objectStore(FILES);
    const request = store.get(fileId);

    request.onsuccess = () => {
      const file = request.result;

      if (!file || file.userId !== userId) {
        abort("File not found.");
        return;
      }

      store.put({
        ...file,
        ...changes,
      });

      setResult(file);
    };
  });
}

// ---------------- TRASH ----------------

export async function moveToTrash(userId, fileId) {
  const file = await updateFile(userId, fileId, {
    isTrashed: true,
    deletedAt: new Date().toISOString(),
  });

  await logActivity(userId, "trash", file.name, fileId);

  return true;
}

export async function restoreFile(userId, fileId) {
  const file = await updateFile(userId, fileId, {
    isTrashed: false,
    deletedAt: null,
  });

  await logActivity(userId, "restore", file.name, fileId);

  return true;
}

export async function permanentlyDeleteFile(userId, fileId) {
  const file = await runTransaction(
    FILES,
    "readwrite",
    (transaction, setResult, abort) => {
      const store = transaction.objectStore(FILES);
      const request = store.get(fileId);

      request.onsuccess = () => {
        const currentFile = request.result;

        if (!currentFile || currentFile.userId !== userId) {
          abort("File not found.");
          return;
        }

        if (!currentFile.isTrashed) {
          abort("Move the file to Trash first.");
          return;
        }

        store.delete(fileId);
        setResult(currentFile);
      };
    }
  );

  await logActivity(userId, "permanent_delete", file.name, fileId);

  return true;
}

export async function deleteFile(userId, fileId) {
  return moveToTrash(userId, fileId);
}

// ---------------- SHARING ----------------

export async function shareFile(userId, fileId, recipientEmail) {
  const email = String(recipientEmail || "").trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address.");
  }

  const shareDetails = {
    id: crypto.randomUUID(),
    email,
    sharedAt: new Date().toISOString(),
  };

  const file = await runTransaction(
    FILES,
    "readwrite",
    (transaction, setResult, abort) => {
      const store = transaction.objectStore(FILES);
      const request = store.get(fileId);

      request.onsuccess = () => {
        const currentFile = request.result;

        if (
          !currentFile ||
          currentFile.userId !== userId ||
          currentFile.isTrashed
        ) {
          abort("File not found or unavailable.");
          return;
        }

        const sharedWith = currentFile.sharedWith || [];

        if (sharedWith.some((item) => item.email === email)) {
          abort("This email already has a share entry.");
          return;
        }

        store.put({
          ...currentFile,
          sharedWith: [...sharedWith, shareDetails],
        });

        setResult(currentFile);
      };
    }
  );

  await logActivity(
    userId,
    "share",
    file.name,
    fileId,
    `Shared with ${email}`
  );

  return shareDetails;
}

export async function getSharedFiles(userId) {
  const files = await getAllUserFiles(userId);

  return files
    .filter(
      (file) =>
        !file.isTrashed &&
        Array.isArray(file.sharedWith) &&
        file.sharedWith.length > 0
    )
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export async function removeShare(userId, fileId, shareId) {
  const result = await runTransaction(
    FILES,
    "readwrite",
    (transaction, setResult, abort) => {
      const store = transaction.objectStore(FILES);
      const request = store.get(fileId);

      request.onsuccess = () => {
        const file = request.result;

        if (!file || file.userId !== userId) {
          abort("File not found.");
          return;
        }

        const sharedWith = file.sharedWith || [];
        const removed = sharedWith.find((item) => item.id === shareId);

        store.put({
          ...file,
          sharedWith: sharedWith.filter((item) => item.id !== shareId),
        });

        setResult({ file, removed });
      };
    }
  );

  if (result.removed) {
    await logActivity(
      userId,
      "revoke_share",
      result.file.name,
      fileId,
      `Sharing removed for ${result.removed.email}`
    );
  }

  return true;
}

// ---------------- FOLDERS ----------------

export async function createFolder(userId, folderName) {
  const name = String(folderName || "").trim();

  if (!userId || !name) {
    throw new Error("Enter a folder name.");
  }

  const existing = await getFolders(userId);

  if (
    existing.some(
      (folder) => folder.name.toLowerCase() === name.toLowerCase()
    )
  ) {
    throw new Error("A folder with this name already exists.");
  }

  const folder = {
    id: crypto.randomUUID(),
    userId,
    name,
    createdAt: new Date().toISOString(),
  };

  await runTransaction(FOLDERS, "readwrite", (transaction) => {
    transaction.objectStore(FOLDERS).add(folder);
  });

  await logActivity(userId, "folder_created", name);

  return folder;
}

export async function getFolders(userId) {
  if (!userId) return [];

  const folders = await runTransaction(
    FOLDERS,
    "readonly",
    (transaction, setResult) => {
      const request = transaction
        .objectStore(FOLDERS)
        .index("userId")
        .getAll(userId);

      request.onsuccess = () => setResult(request.result || []);
    }
  );

  return folders.sort((a, b) => a.name.localeCompare(b.name));
}

export async function renameFolder(userId, folderId, newName) {
  const name = String(newName || "").trim();

  if (!name) {
    throw new Error("Enter a folder name.");
  }

  const folders = await getFolders(userId);

  if (
    folders.some(
      (folder) =>
        folder.id !== folderId &&
        folder.name.toLowerCase() === name.toLowerCase()
    )
  ) {
    throw new Error("A folder with this name already exists.");
  }

  const folder = await runTransaction(
    FOLDERS,
    "readwrite",
    (transaction, setResult, abort) => {
      const store = transaction.objectStore(FOLDERS);
      const request = store.get(folderId);

      request.onsuccess = () => {
        const currentFolder = request.result;

        if (!currentFolder || currentFolder.userId !== userId) {
          abort("Folder not found.");
          return;
        }

        store.put({
          ...currentFolder,
          name,
        });

        setResult(currentFolder);
      };
    }
  );

  await logActivity(userId, "folder_renamed", name);

  return true;
}

export async function deleteFolder(userId, folderId) {
  const result = await runTransaction(
    [FOLDERS, FILES],
    "readwrite",
    (transaction, setResult, abort) => {
      const folderStore = transaction.objectStore(FOLDERS);
      const fileStore = transaction.objectStore(FILES);

      const folderRequest = folderStore.get(folderId);
      const filesRequest = fileStore.index("userId").getAll(userId);

      let folderLoaded = false;
      let filesLoaded = false;
      let folder;
      let files;

      const finish = () => {
        if (!folderLoaded || !filesLoaded) return;

        if (!folder || folder.userId !== userId) {
          abort("Folder not found.");
          return;
        }

        files
          .filter((file) => file.folderId === folderId)
          .forEach((file) => {
            fileStore.put({
              ...file,
              folderId: null,
            });
          });

        folderStore.delete(folderId);
        setResult(folder);
      };

      folderRequest.onsuccess = () => {
        folder = folderRequest.result;
        folderLoaded = true;
        finish();
      };

      filesRequest.onsuccess = () => {
        files = filesRequest.result || [];
        filesLoaded = true;
        finish();
      };
    }
  );

  await logActivity(userId, "folder_deleted", result.name);

  return true;
}

export async function moveFileToFolder(userId, fileId, folderId) {
  await runTransaction(
    [FILES, FOLDERS],
    "readwrite",
    (transaction, setResult, abort) => {
      const fileStore = transaction.objectStore(FILES);
      const folderStore = transaction.objectStore(FOLDERS);

      const fileRequest = fileStore.get(fileId);

      fileRequest.onsuccess = () => {
        const file = fileRequest.result;

        if (!file || file.userId !== userId || file.isTrashed) {
          abort("File not found or unavailable.");
          return;
        }

        const saveFileToFolder = () => {
          fileStore.put({
            ...file,
            folderId: folderId || null,
          });

          setResult(file);
        };

        if (!folderId) {
          saveFileToFolder();
          return;
        }

        const folderRequest = folderStore.get(folderId);

        folderRequest.onsuccess = () => {
          const folder = folderRequest.result;

          if (!folder || folder.userId !== userId) {
            abort("Folder not found.");
            return;
          }

          saveFileToFolder();
        };
      };
    }
  );

  const files = await getAllUserFiles(userId);
  const file = files.find((item) => item.id === fileId);

  await logActivity(
    userId,
    "file_moved",
    file?.name || "",
    fileId,
    folderId ? "Moved into folder" : "Moved to root"
  );

  return true;
}
