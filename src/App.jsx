import { useEffect, useRef, useState } from "react";
import {
  Cloud, LayoutDashboard, FolderOpen, Share2, Trash2,
  Settings, Search, Bell, Plus, FileText, Image,
  FileSpreadsheet, Download, HardDrive, UploadCloud,
  Menu, X, LogOut, File, RotateCcw, Users, Mail,
  ShieldCheck, FolderPlus, FolderInput, Pencil,
  History, Eye, Clock3, ListRestart, Check,
  CheckCheck, BellOff
} from "lucide-react";

import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "./firebase";
import Login from "./Login";

import {
  saveFile,
  getFiles,
  getTrashFiles,
  moveToTrash,
  restoreFile,
  permanentlyDeleteFile,
  shareFile,
  getSharedFiles,
  removeShare,
  createFolder,
  getFolders,
  renameFolder,
  deleteFolder,
  moveFileToFolder,
  getActivities,
  clearActivityHistory,
} from "./database";

import "./App.css";

function formatSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileIcon(file) {
  const ext = file.name?.split(".").pop()?.toLowerCase();

  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) {
    return { Icon: Image, color: "purple" };
  }

  if (["xls", "xlsx", "csv"].includes(ext)) {
    return { Icon: FileSpreadsheet, color: "green" };
  }

  if (ext === "pdf") {
    return { Icon: FileText, color: "orange" };
  }

  return { Icon: File, color: "blue" };
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [active, setActive] = useState("Dashboard");
  const [files, setFiles] = useState([]);
  const [trashFiles, setTrashFiles] = useState([]);
  const [sharedFiles, setSharedFiles] = useState([]);
  const [folders, setFolders] = useState([]);
  const [activities, setActivities] = useState([]);

  const [search, setSearch] = useState("");
  const [activeFolder, setActiveFolder] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [folderModal, setFolderModal] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);

  const [moveModal, setMoveModal] = useState(false);
  const [movingFile, setMovingFile] = useState(null);
  const [targetFolderId, setTargetFolderId] = useState("");
  const [moving, setMoving] = useState(false);

  const [shareModal, setShareModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [sharing, setSharing] = useState(false);

  const [previewFile, setPreviewFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadTotal, setUploadTotal] = useState(0);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [currentUploadFile, setCurrentUploadFile] = useState("");
  const [uploadComplete, setUploadComplete] = useState(false);

  const [notifications, setNotifications] = useState([]);
  const [notificationOpen, setNotificationOpen] = useState(false);

  const [clearingActivities, setClearingActivities] = useState(false);

  const fileInput = useRef(null);
  const notificationRef = useRef(null);

  const userName =
    user?.displayName || user?.email?.split("@")[0] || "User";

  const userInitial = userName.charAt(0).toUpperCase();

  // AUTHENTICATION
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // NOTIFICATIONS
  useEffect(() => {
    if (!user) {
      setNotifications([]);
      return;
    }

    try {
      const saved = localStorage.getItem(
        `cloudnest_notifications_${user.uid}`
      );

      setNotifications(saved ? JSON.parse(saved) : []);
    } catch {
      setNotifications([]);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;

    localStorage.setItem(
      `cloudnest_notifications_${user.uid}`,
      JSON.stringify(notifications)
    );
  }, [notifications, user]);

  const addNotification = (title, message, type = "info") => {
    setNotifications((previous) =>
      [
        {
          id: `${Date.now()}-${Math.random()}`,
          title,
          message,
          type,
          createdAt: new Date().toISOString(),
          read: false,
        },
        ...previous,
      ].slice(0, 50)
    );
  };

  const unreadCount = notifications.filter((item) => !item.read).length;

  // CLOSE NOTIFICATION PANEL
  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(event.target)
      ) {
        setNotificationOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () =>
      document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // PREVIEW URL
  useEffect(() => {
    if (!previewFile?.blob) {
      setPreviewUrl("");
      return;
    }

    const url = URL.createObjectURL(previewFile.blob);
    setPreviewUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [previewFile]);

  // LOAD DATA
  const refreshFiles = async () => {
    if (!user) return;

    const [
      normalFiles,
      deletedFiles,
      shared,
      userFolders,
      userActivities,
    ] = await Promise.all([
      getFiles(user.uid),
      getTrashFiles(user.uid),
      getSharedFiles(user.uid),
      getFolders(user.uid),
      getActivities(user.uid),
    ]);

    setFiles(normalFiles);
    setTrashFiles(deletedFiles);
    setSharedFiles(shared);
    setFolders(userFolders);
    setActivities(userActivities);
  };

  useEffect(() => {
    if (!user) {
      setFiles([]);
      setTrashFiles([]);
      setSharedFiles([]);
      setFolders([]);
      setActivities([]);
      return;
    }

    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const [
          normalFiles,
          deletedFiles,
          shared,
          userFolders,
          userActivities,
        ] = await Promise.all([
          getFiles(user.uid),
          getTrashFiles(user.uid),
          getSharedFiles(user.uid),
          getFolders(user.uid),
          getActivities(user.uid),
        ]);

        if (!cancelled) {
          setFiles(normalFiles);
          setTrashFiles(deletedFiles);
          setSharedFiles(shared);
          setFolders(userFolders);
          setActivities(userActivities);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [user]);

  // UPLOAD
  const handleUpload = async (event) => {
    const selected = Array.from(event.target.files || []);

    if (!selected.length || !user) return;

    setUploading(true);
    setUploadComplete(false);
    setUploadProgress(0);
    setUploadedCount(0);
    setUploadTotal(selected.length);
    setError("");

    try {
      for (let i = 0; i < selected.length; i++) {
        setCurrentUploadFile(selected[i].name);

        await saveFile(user.uid, selected[i]);

        setUploadedCount(i + 1);
        setUploadProgress(
          Math.round(((i + 1) / selected.length) * 100)
        );
      }

      await refreshFiles();

      setActive("My Files");
      setActiveFolder(null);
      setUploadComplete(true);

      addNotification(
        "Upload completed",
        `${selected.length} file(s) uploaded successfully.`,
        "success"
      );
    } catch (err) {
      setError(`Upload failed: ${err.message}`);
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  // CREATE FOLDER
  const handleCreateFolder = async (event) => {
    event.preventDefault();

    const name = folderName.trim();

    if (!name) return;

    if (
      folders.some(
        (folder) => folder.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      setError("A folder with this name already exists.");
      return;
    }

    setCreatingFolder(true);
    setError("");

    try {
      await createFolder(user.uid, name);
      await refreshFiles();

      addNotification(
        "Folder created",
        `${name} was created successfully.`,
        "folder"
      );

      setFolderName("");
      setFolderModal(false);
      setActive("My Files");
      setActiveFolder(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingFolder(false);
    }
  };

  // RENAME FOLDER
  const handleRenameFolder = async (folder) => {
    const name = window.prompt("Enter new folder name:", folder.name);

    if (name === null || !name.trim()) return;

    try {
      await renameFolder(user.uid, folder.id, name.trim());
      await refreshFiles();

      addNotification("Folder renamed", `Folder renamed to ${name}.`);
    } catch (err) {
      setError(err.message);
    }
  };

  // DELETE FOLDER
  const handleDeleteFolder = async (folder) => {
    if (
      !window.confirm(
        `Delete "${folder.name}"? Files inside will remain in My Files.`
      )
    ) return;

    try {
      await deleteFolder(user.uid, folder.id);

      if (activeFolder === folder.id) setActiveFolder(null);

      await refreshFiles();
      addNotification("Folder deleted", `${folder.name} was deleted.`);
    } catch (err) {
      setError(err.message);
    }
  };

  // MOVE FILE
  const openMoveModal = (file) => {
    setMovingFile(file);
    setTargetFolderId(file.folderId || "");
    setMoveModal(true);
    setError("");
  };

  const handleMoveFile = async (event) => {
    event.preventDefault();

    if (!movingFile) return;

    setMoving(true);

    try {
      await moveFileToFolder(
        user.uid,
        movingFile.id,
        targetFolderId || null
      );

      await refreshFiles();

      setMoveModal(false);
      setMovingFile(null);
      setActive("My Files");
      setActiveFolder(targetFolderId || null);

      addNotification("File moved", `${movingFile.name} was moved.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setMoving(false);
    }
  };

  // PREVIEW
  const getPreviewKind = (file) => {
    const ext = file?.name?.split(".").pop()?.toLowerCase();

    if (
      ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"].includes(ext)
    ) return "image";

    if (ext === "pdf") return "pdf";

    if (["txt", "md", "json", "csv", "log"].includes(ext)) {
      return "text";
    }

    return "unsupported";
  };

  const handlePreview = (file) => {
    if (!file?.blob) {
      setError("Preview is unavailable for this file.");
      return;
    }

    setPreviewFile(file);
  };

  // DOWNLOAD
  const handleDownload = (file) => {
    if (!file?.blob) {
      setError("File data is unavailable.");
      return;
    }

    const url = URL.createObjectURL(file.blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = file.name;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // TRASH
  const handleDelete = async (file) => {
    if (!window.confirm(`Move "${file.name}" to Trash?`)) return;

    try {
      await moveToTrash(user.uid, file.id);
      await refreshFiles();

      addNotification("File moved to Trash", file.name, "warning");
    } catch (err) {
      setError(err.message);
    }
  };

  // RESTORE
  const handleRestore = async (file) => {
    try {
      await restoreFile(user.uid, file.id);
      await refreshFiles();

      addNotification("File restored", file.name, "success");
    } catch (err) {
      setError(err.message);
    }
  };

  // PERMANENT DELETE
  const handlePermanentDelete = async (file) => {
    if (!window.confirm(`Permanently delete "${file.name}"?`)) return;

    try {
      await permanentlyDeleteFile(user.uid, file.id);
      await refreshFiles();

      addNotification("File permanently deleted", file.name, "warning");
    } catch (err) {
      setError(err.message);
    }
  };

  // SHARE
  const openShareModal = (file) => {
    setSelectedFile(file);
    setRecipientEmail("");
    setShareModal(true);
    setError("");
  };

  const handleShare = async (event) => {
    event.preventDefault();

    const email = recipientEmail.trim();

    if (!email || !selectedFile) return;

    if (email.toLowerCase() === user.email?.toLowerCase()) {
      setError("You cannot share a file with your own email.");
      return;
    }

    setSharing(true);

    try {
      await shareFile(user.uid, selectedFile.id, email);
      await refreshFiles();

      addNotification(
        "Sharing entry added",
        `${selectedFile.name} has a sharing entry for ${email}.`,
        "success"
      );

      setShareModal(false);
      setSelectedFile(null);
      setRecipientEmail("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSharing(false);
    }
  };

  // REMOVE SHARE
  const handleRemoveShare = async (file, share) => {
    if (!window.confirm(`Remove sharing entry for ${share.email}?`)) {
      return;
    }

    try {
      await removeShare(user.uid, file.id, share.id);
      await refreshFiles();

      addNotification("Sharing entry removed", share.email, "warning");
    } catch (err) {
      setError(err.message);
    }
  };

  // ACTIVITY HISTORY
  const handleClearActivities = async () => {
    if (!window.confirm("Clear complete activity history?")) return;

    setClearingActivities(true);

    try {
      await clearActivityHistory(user.uid);
      setActivities([]);
    } catch (err) {
      setError(err.message);
    } finally {
      setClearingActivities(false);
    }
  };

  // LOGOUT
  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      setError(err.message);
    }
  };

  // SEARCH
  const filteredFiles = files.filter((file) =>
    file.name.toLowerCase().includes(search.toLowerCase())
  );

  const filteredTrash = trashFiles.filter((file) =>
    file.name.toLowerCase().includes(search.toLowerCase())
  );

  const filteredShared = sharedFiles.filter((file) =>
    file.name.toLowerCase().includes(search.toLowerCase())
  );

  const folderFiles = activeFolder
    ? filteredFiles.filter((file) => file.folderId === activeFolder)
    : filteredFiles.filter((file) => !file.folderId);

  const displayedFiles =
    active === "Trash"
      ? filteredTrash
      : active === "Shared Files"
      ? filteredShared
      : active === "My Files"
      ? folderFiles
      : filteredFiles;

  // STATISTICS
  const totalBytes = files.reduce(
    (total, file) => total + (file.size || 0),
    0
  );

  const categories = new Set(
    files.map((file) => file.name.split(".").pop().toLowerCase())
  ).size;

  const totalShareEntries = sharedFiles.reduce(
    (total, file) => total + (file.sharedWith?.length || 0),
    0
  );

  const navigation = [
    { name: "Dashboard", icon: LayoutDashboard },
    { name: "My Files", icon: FolderOpen },
    { name: "Shared Files", icon: Share2 },
    { name: "Trash", icon: Trash2 },
    { name: "Activity History", icon: History },
  ];

  if (authLoading) {
    return (
      <div className="auth-loading">
        <div className="auth-loading-icon"><Cloud size={32} /></div>
        <h2>CLOUDNEST</h2>
        <p>Preparing your workspace...</p>
      </div>
    );
  }

  if (!user) return <Login />;

  return (
    <div className="app-container">

      <style>{`
        .notification-wrapper{position:relative}
        .notification-panel{
          position:absolute;right:0;top:52px;z-index:1000;
          width:350px;max-width:calc(100vw - 25px);
          max-height:450px;overflow:auto;background:white;
          border:1px solid #e2e9dc;border-radius:15px;
          box-shadow:0 12px 35px rgba(30,45,30,.16)
        }
        .notification-panel-header,.notification-item{
          display:flex;align-items:center;gap:12px;
          padding:13px;border-bottom:1px solid #edf0e9
        }
        .notification-panel-header{justify-content:space-between}
        .notification-item{align-items:flex-start}
        .notification-item-content{flex:1;min-width:0}
        .notification-item-content p{overflow-wrap:anywhere}
        .notification-item.unread{background:#f3f7ef}
        .notification-empty{text-align:center;padding:30px}
        .notification-panel-footer{text-align:center;padding:12px;font-size:11px}
        .settings-panel{display:grid;gap:16px}
        .settings-profile,.settings-info{
          display:flex;align-items:center;gap:15px;
          padding:20px;border:1px solid #e5eadf;
          border-radius:14px;background:#fff
        }
        .settings-info p{margin:5px 0 0;color:#849080}
        .settings-info svg{color:#708b58;flex-shrink:0}
        .settings-profile .user-avatar{
          width:48px;height:48px;display:grid;place-items:center;
          border-radius:50%;background:#eaf0e2;color:#536b43;font-weight:700
        }
        .settings-profile p{margin:5px 0 0;color:#849080}
        .share-demo-note{
          display:flex;gap:9px;align-items:flex-start;
          padding:12px;margin:12px 0;background:#f2f6ed;
          border-radius:9px;font-size:12px;color:#61745a
        }
        .preview-content iframe{width:100%;height:65vh;border:0}
        .preview-content img{max-width:100%;max-height:65vh;object-fit:contain}
        .preview-unsupported{text-align:center;padding:35px}
        .file-preview-name{
          border:0;background:transparent;text-align:left;
          cursor:pointer;color:inherit;min-width:0
        }
        .file-preview-name strong{overflow-wrap:anywhere}
        .upload-progress-card{
          padding:18px;margin-bottom:20px;background:white;
          border:1px solid #e4eadf;border-radius:14px
        }
        .upload-progress-header{display:flex;align-items:center;gap:12px}
        .upload-progress-info{flex:1}
        .upload-progress-info span{display:block;font-size:12px;color:#849080;margin-top:4px}
        .upload-progress-track{height:8px;background:#e9eee4;border-radius:20px;margin-top:14px;overflow:hidden}
        .upload-progress-fill{height:100%;background:#78945e;transition:width .2s}
        .upload-current-file,.upload-success-text{font-size:12px;color:#718168}
        .upload-progress-icon{color:#78945e}
        .upload-finished{background:#4d9660}
        .file-error{
          display:flex;justify-content:space-between;gap:10px;
          padding:13px;margin:12px 0;background:#fff0ed;
          color:#a53e35;border-radius:10px
        }
        .file-error button{border:0;background:transparent;color:inherit;cursor:pointer}
        .notification-read-button{border:0;background:transparent;cursor:pointer}
        @media(max-width:480px){
          .notification-panel{position:fixed;top:70px;right:10px}
        }
      `}</style>

      {/* SIDEBAR */}
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-icon"><Cloud size={25} /></div>
          <span>CLOUD<span className="brand-light">NEST</span></span>
          <button className="close-menu" onClick={() => setMenuOpen(false)}>
            <X />
          </button>
        </div>

        <div className="workspace">
          <div className="workspace-avatar">CN</div>
          <div>
            <strong>My Workspace</strong>
            <small>Personal Account</small>
          </div>
        </div>

        <p className="nav-heading">MENU</p>

        <nav className="navigation">
          {navigation.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.name}
                className={`nav-item ${active === item.name ? "active" : ""}`}
                onClick={() => {
                  setActive(item.name);
                  setActiveFolder(null);
                  setSearch("");
                  setMenuOpen(false);
                }}
              >
                <Icon size={19} />
                <span>{item.name}</span>

                {item.name === "Trash" && (
                  <span className="trash-count">{trashFiles.length}</span>
                )}

                {item.name === "Shared Files" && (
                  <span className="trash-count">{sharedFiles.length}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="folder-sidebar-heading">
          <p className="nav-heading">MY FOLDERS</p>
          <button
            className="folder-add-small"
            title="Create folder"
            onClick={() => setFolderModal(true)}
          >
            <Plus size={17} />
          </button>
        </div>

        <div className="sidebar-folder-list">
          {folders.length === 0 ? (
            <p className="no-folders-text">No folders yet</p>
          ) : (
            folders.map((folder) => (
              <div
                className={`sidebar-folder-item ${
                  activeFolder === folder.id ? "selected" : ""
                }`}
                key={folder.id}
              >
                <button
                  className="sidebar-folder-open"
                  onClick={() => {
                    setActive("My Files");
                    setActiveFolder(folder.id);
                    setSearch("");
                    setMenuOpen(false);
                  }}
                >
                  <FolderOpen size={17} />
                  <span>{folder.name}</span>
                </button>

                <div className="sidebar-folder-actions">
                  <button
                    title="Rename"
                    onClick={() => handleRenameFolder(folder)}
                  >
                    <Pencil size={13} />
                  </button>

                  <button
                    title="Delete"
                    onClick={() => handleDeleteFolder(folder)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <p className="nav-heading tools-heading">PREFERENCES</p>

        <button
          className={`nav-item ${active === "Settings" ? "active" : ""}`}
          onClick={() => {
            setActive("Settings");
            setMenuOpen(false);
          }}
        >
          <Settings size={19} />
          <span>Settings</span>
        </button>

        <div className="storage-box">
          <div className="storage-icon"><HardDrive size={20} /></div>
          <strong>Local Storage</strong>
          <p>{formatSize(totalBytes)} <span>saved</span></p>
          <div className="progress-track">
            <div className="progress-value" />
          </div>
          <small>Stored in this browser</small>
        </div>

        <div className="sidebar-user">
          <div className="user-avatar">{userInitial}</div>
          <div className="user-details">
            <strong>{userName}</strong>
            <small>{user.email}</small>
          </div>
          <button className="logout-button" onClick={handleLogout}>
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      {/* MAIN */}
      <main className="main-content">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMenuOpen(true)}>
            <Menu />
          </button>

          <div className="breadcrumb">
            My Workspace <span>/</span> <strong>{active}</strong>
          </div>

          <div className="top-actions">
            <div className="search-box">
              <Search size={18} />
              <input
                placeholder="Search your files..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <div className="notification-wrapper" ref={notificationRef}>
              <button
                type="button"
                className="notification-btn"
                onClick={() => setNotificationOpen((value) => !value)}
                title="Notifications"
              >
                <Bell size={20} />
                {unreadCount > 0 && (
                  <span className="notification-count">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notificationOpen && (
                <div className="notification-panel">
                  <div className="notification-panel-header">
                    <strong>Notifications ({unreadCount} new)</strong>
                    <div>
                      <button
                        title="Mark all read"
                        onClick={() =>
                          setNotifications((previous) =>
                            previous.map((item) => ({ ...item, read: true }))
                          )
                        }
                      >
                        <CheckCheck size={16} />
                      </button>
                      <button
                        title="Clear all"
                        onClick={() => setNotifications([])}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  {notifications.length ? (
                    notifications.map((item) => (
                      <div
                        className={`notification-item ${
                          item.read ? "" : "unread"
                        }`}
                        key={item.id}
                      >
                        <div className="notification-item-content">
                          <strong>{item.title}</strong>
                          <p>{item.message}</p>
                          <small>
                            {new Date(item.createdAt).toLocaleString()}
                          </small>
                        </div>

                        {!item.read && (
                          <button
                            className="notification-read-button"
                            onClick={() =>
                              setNotifications((previous) =>
                                previous.map((n) =>
                                  n.id === item.id
                                    ? { ...n, read: true }
                                    : n
                                )
                              )
                            }
                          >
                            <Check size={16} />
                          </button>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="notification-empty">
                      <BellOff size={30} />
                      <strong>No notifications</strong>
                      <p>You're all caught up!</p>
                    </div>
                  )}

                  <div className="notification-panel-footer">
                    CLOUDNEST · Workspace activity
                  </div>
                </div>
              )}
            </div>

            <div className="top-avatar">{userInitial}</div>
          </div>
        </header>

        <div className="dashboard-content">
          {/* WELCOME */}
          <section className="welcome-section">
            <div>
              <p className="eyebrow">YOUR CLOUD WORKSPACE</p>
              <h1>
                {active === "Dashboard"
                  ? `Welcome back, ${userName}!`
                  : active === "Trash"
                  ? "Recycle Bin"
                  : active}
              </h1>
              <p className="welcome-subtitle">
                Everything you need, securely stored in one place.
              </p>
            </div>

            <button
              className="upload-button"
              onClick={() => fileInput.current?.click()}
              disabled={uploading}
            >
              <Plus size={19} />
              {uploading ? "Uploading..." : "Upload Files"}
            </button>

            <input
              type="file"
              multiple
              hidden
              ref={fileInput}
              onChange={handleUpload}
            />
          </section>

          {/* UPLOAD PROGRESS */}
          {(uploading || uploadComplete) && (
            <div className="upload-progress-card">
              <div className="upload-progress-header">
                <div className="upload-progress-icon">
                  <UploadCloud size={22} />
                </div>

                <div className="upload-progress-info">
                  <strong>
                    {uploadComplete
                      ? "Upload completed successfully!"
                      : "Uploading your files..."}
                  </strong>
                  <span>
                    {uploadedCount} of {uploadTotal} files
                  </span>
                </div>

                <strong>{uploadProgress}%</strong>
              </div>

              <div className="upload-progress-track">
                <div
                  className={`upload-progress-fill ${
                    uploadComplete ? "upload-finished" : ""
                  }`}
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>

              {uploading && <p className="upload-current-file">{currentUploadFile}</p>}
              {uploadComplete && (
                <p className="upload-success-text">
                  All selected files are saved in My Files.
                </p>
              )}
            </div>
          )}

          {error && (
            <div className="file-error">
              <span>{error}</span>
              <button onClick={() => setError("")}>Dismiss</button>
            </div>
          )}

          {/* STATISTICS */}
          <section className="stats-grid">
            <div className="stat-card">
              <div className="stat-top">
                <div className="stat-icon blue-bg"><HardDrive /></div>
                <span className="stat-label">LOCAL STORAGE</span>
              </div>
              <h2>{formatSize(totalBytes)}</h2>
              <p>Total file size saved</p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <div className="stat-icon purple-bg"><FolderOpen /></div>
                <span className="stat-label">TOTAL FILES</span>
              </div>
              <h2>{String(files.length).padStart(2, "0")}</h2>
              <p>Your saved documents</p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <div className="stat-icon green-bg"><Share2 /></div>
                <span className="stat-label">SHARED FILES</span>
              </div>
              <h2>{String(sharedFiles.length).padStart(2, "0")}</h2>
              <p>{totalShareEntries} sharing entries</p>
            </div>

            <div className="stat-card">
              <div className="stat-top">
                <div className="stat-icon orange-bg"><Image /></div>
                <span className="stat-label">FILE CATEGORIES</span>
              </div>
              <h2>{String(categories).padStart(2, "0")}</h2>
              <p>Different file types</p>
            </div>
          </section>

          {/* QUICK ACCESS */}
          {active === "Dashboard" && (
            <section className="quick-section">
              <div className="section-heading">
                <div>
                  <h2>Quick Access</h2>
                  <p>Jump back into your workspace</p>
                </div>
              </div>

              <div className="quick-grid">
                <button
                  className="quick-card"
                  onClick={() => setActive("My Files")}
                >
                  <div className="quick-icon blue-bg"><FolderOpen /></div>
                  <strong>My Files</strong>
                  <span>Browse documents</span>
                </button>

                <button
                  className="quick-card"
                  onClick={() => setActive("Shared Files")}
                >
                  <div className="quick-icon purple-bg"><Share2 /></div>
                  <strong>Shared Files</strong>
                  <span>Manage sharing entries</span>
                </button>

                <button
                  className="quick-card"
                  onClick={() => fileInput.current?.click()}
                >
                  <div className="quick-icon green-bg"><UploadCloud /></div>
                  <strong>Upload Files</strong>
                  <span>Add new documents</span>
                </button>
              </div>
            </section>
          )}

          {/* FILE SECTION */}
          <section className="files-section">
            <div className="section-heading">
              <div>
                <h2>
                  {active === "Trash"
                    ? "Recycle Bin"
                    : active === "My Files" && activeFolder
                    ? folders.find((f) => f.id === activeFolder)?.name || "Folder"
                    : active === "My Files"
                    ? "My Files"
                    : active === "Shared Files"
                    ? "Shared Files"
                    : active === "Settings"
                    ? "Settings"
                    : active === "Activity History"
                    ? "Activity History"
                    : "Recent Files"}
                </h2>

                <p>
                  {active === "Trash"
                    ? "Restore or permanently delete your files"
                    : active === "Shared Files"
                    ? "Manage your file sharing entries"
                    : "Your saved documents"}
                </p>
              </div>

              {active !== "Trash" &&
                active !== "Shared Files" &&
                active !== "Settings" &&
                active !== "Activity History" && (
                  <button
                    className="create-folder-button"
                    onClick={() => setFolderModal(true)}
                  >
                    <FolderPlus size={17} />
                    Create Folder
                  </button>
                )}
            </div>

            {/* ACTIVITY */}
            {active === "Activity History" ? (
              <div className="activity-panel">
                <div className="activity-panel-heading">
                  <div>
                    <h3>Recent Activity</h3>
                    <p>Your workspace activity timeline.</p>
                  </div>

                  <button
                    className="activity-clear-button"
                    onClick={handleClearActivities}
                    disabled={!activities.length || clearingActivities}
                  >
                    <ListRestart size={16} />
                    {clearingActivities ? "Clearing..." : "Clear history"}
                  </button>
                </div>

                {loading ? (
                  <div className="empty-state">Loading activity...</div>
                ) : activities.length ? (
                  <div className="activity-list">
                    {activities.map((item) => (
                      <div className="activity-row" key={item.id}>
                        <div className="activity-icon">
                          <Clock3 size={17} />
                        </div>
                        <div className="activity-copy">
                          <strong>
                            {String(item.action || "Activity").replaceAll("_", " ")}
                          </strong>
                          {item.fileName && <span>{item.fileName}</span>}
                          {item.details && <small>{item.details}</small>}
                        </div>
                        <time>
                          {new Date(item.createdAt).toLocaleString()}
                        </time>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <History size={30} />
                    <h3>No activity yet</h3>
                    <p>Your file and folder actions will appear here.</p>
                  </div>
                )}
              </div>

            ) : active === "Settings" ? (
              <div className="settings-panel">
                <div className="settings-profile">
                  <div className="user-avatar">{userInitial}</div>
                  <div>
                    <strong>{userName}</strong>
                    <p>{user.email}</p>
                  </div>
                </div>

                <div className="settings-info">
                  <ShieldCheck size={22} />
                  <div>
                    <strong>Account Authentication</strong>
                    <p>Your account is authenticated through Firebase.</p>
                  </div>
                </div>

                <div className="settings-info">
                  <HardDrive size={22} />
                  <div>
                    <strong>Storage Information</strong>
                    <p>
                      Files are stored locally in this browser using IndexedDB.
                    </p>
                  </div>
                </div>

                <div className="settings-info">
                  <FileText size={22} />
                  <div>
                    <strong>Workspace Overview</strong>
                    <p>{files.length} files · {folders.length} folders · {formatSize(totalBytes)}</p>
                  </div>
                </div>

                <div className="settings-info">
                  <ShieldCheck size={22} />
                  <div>
                    <strong>Data Storage Notice</strong>
                    <p>
                      Local browser files are not automatically synced to other
                      devices. Avoid clearing browser data unless your files
                      have been backed up.
                    </p>
                  </div>
                </div>
              </div>

            ) : active === "Shared Files" ? (
              <div className="shared-list">
                {loading ? (
                  <div className="empty-state">Loading shared files...</div>
                ) : filteredShared.length ? (
                  filteredShared.map((file) => {
                    const { Icon, color } = getFileIcon(file);

                    return (
                      <div className="shared-file-card" key={file.id}>
                        <div className="shared-file-header">
                          <div className="file-name">
                            <div className={`file-icon ${color}`}>
                              <Icon size={20} />
                            </div>
                            <div>
                              <strong>{file.name}</strong>
                              <small>{formatSize(file.size)}</small>
                            </div>
                          </div>
                          <span className="share-status">
                            <Share2 size={14} /> Shared
                          </span>
                        </div>

                        <div className="shared-recipient-heading">
                          <Users size={17} /> Shared with
                        </div>

                        {(file.sharedWith || []).map((share) => (
                          <div className="recipient-row" key={share.id}>
                            <div className="recipient-details">
                              <div className="recipient-avatar">
                                <Mail size={17} />
                              </div>
                              <div>
                                <strong>{share.email}</strong>
                                <small>
                                  Added {new Date(share.sharedAt).toLocaleDateString()}
                                </small>
                              </div>
                            </div>

                            <button
                              className="revoke-button"
                              onClick={() => handleRemoveShare(file, share)}
                            >
                              <X size={15} /> Revoke
                            </button>
                          </div>
                        ))}

                        <div className="shared-file-footer">
                          <span>{file.sharedWith?.length || 0} recipient(s)</span>
                          <button onClick={() => openShareModal(file)}>
                            <Plus size={15} /> Add recipient
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="empty-state">
                    <Share2 size={30} />
                    <h3>No shared files yet</h3>
                    <p>Go to My Files and use the share icon.</p>
                    <button
                      className="upload-button"
                      onClick={() => setActive("My Files")}
                    >
                      Browse My Files
                    </button>
                  </div>
                )}
              </div>

            ) : (
              <div className="file-table">
                <div className="file-table-header">
                  <span>NAME</span>
                  <span>FILE TYPE</span>
                  <span>SIZE</span>
                  <span>MODIFIED</span>
                  <span>ACTION</span>
                </div>

                {loading ? (
                  <div className="empty-state">Loading your files...</div>
                ) : displayedFiles.length ? (
                  displayedFiles.map((file) => {
                    const { Icon, color } = getFileIcon(file);

                    return (
                      <div className="file-row" key={file.id}>
                        <div className="file-name">
                          <div className={`file-icon ${color}`}>
                            <Icon size={20} />
                          </div>
                          <button
                            className="file-preview-name"
                            onClick={() => handlePreview(file)}
                          >
                            <strong>{file.name}</strong>
                          </button>
                        </div>

                        <span className="file-type">{file.type || "File"}</span>
                        <span>{formatSize(file.size)}</span>
                        <span>
                          {new Date(
                            active === "Trash" ? file.deletedAt : file.createdAt
                          ).toLocaleDateString()}
                        </span>

                        <div className="file-actions">
                          {active === "Trash" ? (
                            <>
                              <button
                                className="more-button restore-button"
                                title="Restore"
                                onClick={() => handleRestore(file)}
                              >
                                <RotateCcw size={18} />
                              </button>
                              <button
                                className="more-button delete-file-button"
                                title="Permanently delete"
                                onClick={() => handlePermanentDelete(file)}
                              >
                                <Trash2 size={18} />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                className="more-button"
                                title="Preview"
                                onClick={() => handlePreview(file)}
                              >
                                <Eye size={18} />
                              </button>
                              <button
                                className="more-button"
                                title="Download"
                                onClick={() => handleDownload(file)}
                              >
                                <Download size={18} />
                              </button>
                              <button
                                className="more-button share-file-button"
                                title="Share"
                                onClick={() => openShareModal(file)}
                              >
                                <Share2 size={18} />
                              </button>
                              <button
                                className="more-button"
                                title="Move to folder"
                                onClick={() => openMoveModal(file)}
                              >
                                <FolderInput size={18} />
                              </button>
                              <button
                                className="more-button delete-file-button"
                                title="Move to Trash"
                                onClick={() => handleDelete(file)}
                              >
                                <Trash2 size={18} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="empty-state">
                    {active === "Trash"
                      ? "Your Trash is empty."
                      : search
                      ? "No matching files found."
                      : "No files uploaded yet. Upload your first file!"}
                  </div>
                )}
              </div>
            )}
          </section>

          <footer className="footer">
            <span>© 2026 CLOUDNEST. All rights reserved.</span>
            <span>Secure storage. Simple life.</span>
          </footer>
        </div>
      </main>

      {/* PREVIEW MODAL */}
      {previewFile && (
        <div
          className="share-modal-overlay"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="preview-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="preview-header">
              <div>
                <h2>{previewFile.name}</h2>
                <p>
                  {formatSize(previewFile.size)} · {previewFile.type || "File"}
                </p>
              </div>
              <button
                className="share-close"
                onClick={() => setPreviewFile(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="preview-content">
              {getPreviewKind(previewFile) === "image" && previewUrl && (
                <img src={previewUrl} alt={previewFile.name} />
              )}

              {getPreviewKind(previewFile) === "pdf" && previewUrl && (
                <iframe src={previewUrl} title={previewFile.name} />
              )}

              {getPreviewKind(previewFile) === "text" && previewUrl && (
                <iframe src={previewUrl} title={previewFile.name} />
              )}

              {getPreviewKind(previewFile) === "unsupported" && (
                <div className="preview-unsupported">
                  <FileText size={34} />
                  <h3>Preview not available</h3>
                  <p>Download this file to open it.</p>
                  <button
                    className="upload-button"
                    onClick={() => handleDownload(previewFile)}
                  >
                    <Download size={16} /> Download file
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CREATE FOLDER MODAL */}
      {folderModal && (
        <div
          className="share-modal-overlay"
          onClick={() => !creatingFolder && setFolderModal(false)}
        >
          <div
            className="share-modal folder-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="share-modal-header">
              <div className="share-modal-icon"><FolderPlus size={23} /></div>
              <button
                className="share-close"
                onClick={() => setFolderModal(false)}
                disabled={creatingFolder}
              >
                <X size={20} />
              </button>
            </div>

            <h2>Create New Folder</h2>
            <p className="share-modal-subtitle">
              Organize your files into folders.
            </p>

            <form onSubmit={handleCreateFolder}>
              <label htmlFor="newFolderName">Folder Name</label>
              <input
                id="newFolderName"
                className="folder-name-input"
                type="text"
                placeholder="Example: College Projects"
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
                maxLength={60}
                required
                disabled={creatingFolder}
              />

              <button
                type="submit"
                className="share-submit-button"
                disabled={creatingFolder || !folderName.trim()}
              >
                <FolderPlus size={17} />
                {creatingFolder ? "Creating..." : "Create Folder"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MOVE FILE MODAL */}
      {moveModal && (
        <div
          className="share-modal-overlay"
          onClick={() => !moving && setMoveModal(false)}
        >
          <div
            className="share-modal folder-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="share-modal-header">
              <div className="share-modal-icon"><FolderInput size={23} /></div>
              <button
                className="share-close"
                onClick={() => setMoveModal(false)}
                disabled={moving}
              >
                <X size={20} />
              </button>
            </div>

            <h2>Move to Folder</h2>
            <p className="share-modal-subtitle">
              Choose where to keep this file.
            </p>

            <div className="share-selected-file">
              <FileText size={21} />
              <div>
                <strong>{movingFile?.name}</strong>
                <small>{formatSize(movingFile?.size || 0)}</small>
              </div>
            </div>

            <form onSubmit={handleMoveFile}>
              <label htmlFor="moveTargetFolder">Destination Folder</label>
              <select
                id="moveTargetFolder"
                className="folder-name-input"
                value={targetFolderId}
                onChange={(event) => setTargetFolderId(event.target.value)}
                disabled={moving}
              >
                <option value="">My Files (Root)</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                className="share-submit-button"
                disabled={moving}
              >
                <FolderInput size={17} />
                {moving ? "Moving..." : "Move File"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* SHARE MODAL */}
      {shareModal && (
        <div
          className="share-modal-overlay"
          onClick={() => !sharing && setShareModal(false)}
        >
          <div
            className="share-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="share-modal-header">
              <div className="share-modal-icon"><Share2 size={23} /></div>
              <button
                className="share-close"
                onClick={() => setShareModal(false)}
                disabled={sharing}
              >
                <X size={20} />
              </button>
            </div>

            <h2>Share File</h2>
            <p className="share-modal-subtitle">
              Add an email address to create a sharing entry.
            </p>

            <div className="share-selected-file">
              <FileText size={21} />
              <div>
                <strong>{selectedFile?.name}</strong>
                <small>{formatSize(selectedFile?.size || 0)}</small>
              </div>
            </div>

            <form onSubmit={handleShare}>
              <label htmlFor="recipientEmail">Recipient Email</label>
              <div className="share-input-wrapper">
                <Mail size={18} />
                <input
                  id="recipientEmail"
                  type="email"
                  placeholder="Enter recipient email"
                  value={recipientEmail}
                  onChange={(event) => setRecipientEmail(event.target.value)}
                  required
                  disabled={sharing}
                />
              </div>

              <div className="share-demo-note">
                <ShieldCheck size={17} />
                <span>
                  Demo mode: this records the recipient email. It does not
                  grant access to the actual file.
                </span>
              </div>

              <button
                type="submit"
                className="share-submit-button"
                disabled={sharing}
              >
                <Share2 size={17} />
                {sharing ? "Sharing..." : "Add Sharing Entry"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}