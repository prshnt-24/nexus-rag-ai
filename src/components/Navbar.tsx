import React, { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Bell,
  Boxes,
  Cpu,
  FileCheck2,
  Files,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  LogOut,
  MessageSquareText,
  Search,
  Settings,
  Upload,
  Users,
  Database,
  X,
  FileText,
  Layers3,
  Camera,
  Pencil,
  HelpCircle,
  Trash2,
} from "lucide-react";
import { CollectionItem, DashboardStats, UserProfile, NotificationItem } from "../types.ts";
import {
  fetchCollections,
  fetchNotificationSettings,
  updateNotificationSettings,
  updateUserProfile,
} from "../services/api.ts";

interface NavbarProps {
  user: UserProfile;
  stats: DashboardStats;
  onUpdateUser: (updated: Partial<UserProfile>) => void;
  notifications: NotificationItem[];
  currentTab: string;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
  onOpenUpload: () => void;
  onOpenUpgrade: () => void;
  onSelectTab: (tab: string) => void;
  onLogout: () => void;
}

const primaryTabs = [
  { id: "home", label: "Home" },
  { id: "overview", label: "Overview" },
  { id: "dashboard", label: "Dashboard" },
];

const features = [
  { id: "ai_chat", label: "AI Chat", icon: MessageSquareText },
  { id: "documents", label: "Documents", icon: Files },
  { id: "knowledge_base", label: "Knowledge Base", icon: Database },
  { id: "research_lab", label: "Research Lab", icon: FlaskConical },
  { id: "study_assistant", label: "Study Assistant", icon: GraduationCap },
  { id: "collections", label: "Collections", icon: FolderKanban },
  { id: "sources_citations", label: "Sources & Citations", icon: FileCheck2 },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "integrations", label: "Integrations", icon: Boxes },
  { id: "team_workspace", label: "Team Workspace", icon: Users },
  { id: "automation", label: "Automation", icon: Cpu },
  { id: "settings", label: "Settings", icon: Settings },
];

function resizeAvatar(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const context = canvas.getContext("2d");
      if (!context) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Could not process that image."));
        return;
      }
      context.drawImage(
        image,
        (image.naturalWidth - side) / 2,
        (image.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        256,
        256
      );
      URL.revokeObjectURL(objectUrl);
      resolve(canvas.toDataURL("image/jpeg", 0.86));
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read that image."));
    };
    image.src = objectUrl;
  });
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  stats,
  onUpdateUser,
  notifications,
  currentTab,
  onOpenSearch,
  onOpenNotifications,
  onOpenProfile,
  onOpenUpload,
  onOpenUpgrade,
  onSelectTab,
  onLogout,
}) => {
  const [isQuickPanelOpen, setIsQuickPanelOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState(user.name);
  const [profilePhoto, setProfilePhoto] = useState(user.avatarUrl);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [collections, setCollections] = useState<CollectionItem[] | null>(null);
  const [collectionsError, setCollectionsError] = useState("");
  const [notificationSettings, setNotificationSettings] = useState({ system: true, study: true, upload: true });
  const [notificationsError, setNotificationsError] = useState("");
  const [isSavingNotifications, setIsSavingNotifications] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"logout" | "clear" | null>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const closeProfileButtonRef = useRef<HTMLButtonElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const editProfileRef = useRef<HTMLFormElement>(null);
  const activePrimaryTab = currentTab === "home"
    ? "home"
    : currentTab === "dashboard"
      ? "dashboard"
      : "overview";
  const unreadCount = notifications.filter(notification => !notification.isRead).length;
  const initials = user.name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0])
    .join("")
    .toUpperCase() || "U";
  const profilePhotoKey = `nexus_profile_v2_photo_${user.id}`;

  useEffect(() => {
    try {
      setProfilePhoto(localStorage.getItem(profilePhotoKey) || user.avatarUrl);
    } catch (error) {
      console.error("Could not load the saved profile photo:", error);
      setProfileError("Could not load the saved profile photo.");
    }
  }, [profilePhotoKey, user.avatarUrl]);

  useEffect(() => {
    if (!isProfileOpen) return;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsProfileOpen(false);
    };

    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", closeOnEscape);
    closeProfileButtonRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
      profileButtonRef.current?.focus();
    };
  }, [isProfileOpen]);

  useEffect(() => {
    if (!isProfileOpen) return;
    let active = true;
    setProfileName(user.name);
    setProfileMessage("");
    setProfileError("");
    setCollections(null);
    setCollectionsError("");
    setNotificationsError("");
    setConfirmAction(null);
    setIsHelpOpen(false);

    fetchCollections()
      .then(items => { if (active) setCollections(items); })
      .catch(error => {
        if (active) setCollectionsError(error instanceof Error ? error.message : "Could not load collections.");
      });
    fetchNotificationSettings()
      .then(settings => { if (active) setNotificationSettings(settings); })
      .catch(error => {
        if (active) setNotificationsError(error instanceof Error ? error.message : "Could not load notification settings.");
      });

    return () => { active = false; };
  }, [isProfileOpen, user.name]);

  const saveProfile = async () => {
    const name = profileName.trim();
    if (!name) {
      setProfileError("Enter your name to save.");
      setProfileMessage("");
      return;
    }

    setIsSavingProfile(true);
    setProfileError("");
    setProfileMessage("");
    try {
      const updated = await updateUserProfile({ name });
      onUpdateUser({ name: updated.name });
      setProfileName(updated.name);
      setProfileMessage("Profile saved.");
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Could not update your profile.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const changeAvatar = async (file: File | undefined) => {
    if (!file) return;
    setIsUploadingAvatar(true);
    setProfileError("");
    setProfileMessage("");
    try {
      if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
      const avatarUrl = await resizeAvatar(file);
      localStorage.setItem(profilePhotoKey, avatarUrl);
      setProfilePhoto(avatarUrl);
      setProfileMessage("Photo updated.");
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : "Could not update your photo.");
    } finally {
      setIsUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  };

  const toggleNotifications = async () => {
    const enabled = !Object.values(notificationSettings).every(Boolean);
    const nextSettings = { system: enabled, study: enabled, upload: enabled };
    setIsSavingNotifications(true);
    setNotificationsError("");
    try {
      await updateNotificationSettings(nextSettings);
      setNotificationSettings(nextSettings);
    } catch (error) {
      setNotificationsError(error instanceof Error ? error.message : "Could not update notification settings.");
    } finally {
      setIsSavingNotifications(false);
    }
  };

  const selectTab = (tab: string) => {
    onSelectTab(tab);
    setIsQuickPanelOpen(false);
  };

  return (
    <>
      <header id="nexus-navbar" className="nexus-ref-header">
        <button type="button" className="nexus-ref-brand" onClick={() => selectTab("home")} aria-label="NEXUS home">
          <span className="nexus-ref-brand__logo">N</span>
          <span className="nexus-ref-brand__name">NEXUS</span>
        </button>
        <nav className="nexus-ref-tabs" aria-label="Main navigation">
          {primaryTabs.map(tab => (
            <button
              type="button"
              key={tab.id}
              className={activePrimaryTab === tab.id ? "is-active" : ""}
              aria-current={activePrimaryTab === tab.id ? "page" : undefined}
              onClick={() => selectTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
        <button
          ref={profileButtonRef}
          type="button"
          className="nexus-profile-trigger"
          aria-label={`Open profile for ${user.name}`}
          aria-haspopup="dialog"
          aria-expanded={isProfileOpen}
          onClick={() => setIsProfileOpen(true)}
        >
          <span className="nexus-profile-avatar" aria-hidden="true">
            {profilePhoto && <img src={profilePhoto} alt="" />}
            <span>{initials}</span>
          </span>
          <span className="nexus-profile-trigger__name">{user.name}</span>
        </button>
      </header>

      <button
        type="button"
        className={`nexus-profile-backdrop ${isProfileOpen ? "is-open" : ""}`}
        aria-label="Close profile"
        aria-hidden={!isProfileOpen}
        tabIndex={-1}
        onClick={() => setIsProfileOpen(false)}
      />
      <aside
        className={`nexus-profile-drawer ${isProfileOpen ? "is-open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Your profile"
        aria-hidden={!isProfileOpen}
      >
        <div className="nexus-profile-cover">
          <button
            ref={closeProfileButtonRef}
            type="button"
            className="nexus-profile-close"
            aria-label="Close profile"
            onClick={() => setIsProfileOpen(false)}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="nexus-profile-identity">
          <span className="nexus-profile-avatar-wrap">
            <span className="nexus-profile-avatar nexus-profile-avatar--large" aria-hidden="true">
              {profilePhoto && <img src={profilePhoto} alt="" />}
              <span>{initials}</span>
            </span>
            <button type="button" className="nexus-profile-camera" aria-label="Change photo" onClick={() => avatarInputRef.current?.click()} disabled={isUploadingAvatar}>
              <Camera aria-hidden="true" />
            </button>
          </span>
          <input ref={avatarInputRef} className="nexus-profile-file-input" type="file" accept="image/*" aria-label="Choose profile photo" onChange={event => void changeAvatar(event.target.files?.[0])} />
          <h2>{user.name}</h2>
          <span className="nexus-profile-role">{user.role}</span>
          <p className="nexus-profile-bio">{user.role === "Student" ? "Preparing for exams with NEXUS." : "Your knowledge workspace, powered by NEXUS."}</p>
          <p className="nexus-profile-email">{user.isGuest ? "Temporary guest session" : user.email}</p>
          {user.isGuest && <p className="nexus-profile-muted">Your uploads stay in this isolated workspace and are deleted when you end the session.</p>}
        </div>
        <section className="nexus-profile-section" aria-labelledby="nexus-profile-activity">
          <h3 id="nexus-profile-activity">Your activity</h3>
          <div className="nexus-profile-stats">
            <div><FileText aria-hidden="true" /><strong>{stats.totalDocuments.toLocaleString()}</strong><span>Documents</span></div>
            <div><MessageSquareText aria-hidden="true" /><strong>{stats.totalQueries.toLocaleString()}</strong><span>Questions</span></div>
            <div><Layers3 aria-hidden="true" /><strong>{stats.totalChunks.toLocaleString()}</strong><span>Chunks</span></div>
          </div>
        </section>
        <section className="nexus-profile-section" aria-labelledby="nexus-profile-collections">
          <h3 id="nexus-profile-collections">Collections</h3>
          {collectionsError ? (
            <p className="nexus-profile-feedback is-error" role="alert">{collectionsError}</p>
          ) : collections === null ? (
            <p className="nexus-profile-muted">Loading collections…</p>
          ) : collections.length > 0 ? (
            <div className="nexus-profile-collections">
              {collections.map(collection => (
                <div className="nexus-profile-collection" key={collection.id}>
                  <span>{collection.name}</span>
                  <span>{collection.documentsCount ?? collection.documentCount ?? 0} files</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="nexus-profile-muted">No collections yet. Create one from Collections.</p>
          )}
        </section>
        <section className="nexus-profile-section" aria-labelledby="nexus-profile-account">
          <h3 id="nexus-profile-account">Account</h3>
          <div className="nexus-profile-actions">
            <button type="button" onClick={() => editProfileRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              <Pencil aria-hidden="true" />Edit profile<span aria-hidden="true">›</span>
            </button>
            <button type="button" role="switch" aria-checked={Object.values(notificationSettings).every(Boolean)} aria-busy={isSavingNotifications} onClick={() => void toggleNotifications()} disabled={isSavingNotifications}>
              <Bell aria-hidden="true" />Notifications<span className={`nexus-profile-switch ${Object.values(notificationSettings).every(Boolean) ? "is-on" : ""}`} />
            </button>
            {notificationsError && <p className="nexus-profile-feedback is-error" role="alert">{notificationsError}</p>}
            <button type="button" aria-expanded={isHelpOpen} onClick={() => setIsHelpOpen(open => !open)}>
              <HelpCircle aria-hidden="true" />Help and tips<span aria-hidden="true">{isHelpOpen ? "⌄" : "›"}</span>
            </button>
            {isHelpOpen && (
              <div className="nexus-profile-tips">
                <span>• Upload PDF, DOCX or Markdown files from the dashboard.</span>
                <span>• Ask in plain language, then check the cited page.</span>
                <span>• Press Esc to close this panel.</span>
              </div>
            )}
            <button type="button" onClick={() => setConfirmAction("clear")}>
              <Trash2 aria-hidden="true" />Clear my data<span aria-hidden="true">›</span>
            </button>
            {confirmAction === "clear" && (
              <div className="nexus-profile-confirm">
                <span>Clear your saved profile photo on this device?</span>
                <div>
                  <button type="button" onClick={() => setConfirmAction(null)}>Cancel</button>
                  <button type="button" className="is-danger" onClick={() => {
                    try {
                      localStorage.removeItem(profilePhotoKey);
                      setProfilePhoto(user.avatarUrl);
                      setConfirmAction(null);
                      setProfileMessage("Saved photo cleared.");
                      setProfileError("");
                    } catch (error) {
                      setProfileError(error instanceof Error ? error.message : "Could not clear the saved photo.");
                    }
                  }}>Clear data</button>
                </div>
              </div>
            )}
            <button type="button" className="nexus-profile-signout" onClick={() => setConfirmAction("logout")}>
              <LogOut aria-hidden="true" />{user.isGuest ? "End guest session" : "Log out"}<span aria-hidden="true">›</span>
            </button>
            {confirmAction === "logout" && (
              <div className="nexus-profile-confirm">
                <span>{user.isGuest ? "End this guest session and permanently delete its uploaded files?" : "Log out of your account?"}</span>
                <div>
                  <button type="button" onClick={() => setConfirmAction(null)}>Cancel</button>
                  <button type="button" className="is-danger" onClick={() => { setConfirmAction(null); setIsProfileOpen(false); onLogout(); }}>
                    {user.isGuest ? "End session & delete" : "Log out"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
        <form ref={editProfileRef} className="nexus-profile-section nexus-profile-form" onSubmit={event => { event.preventDefault(); void saveProfile(); }}>
          <h3>Edit profile</h3>
          <label htmlFor="nexus-profile-name">Name</label>
          <input id="nexus-profile-name" value={profileName} maxLength={40} autoComplete="name" onChange={event => setProfileName(event.target.value)} />
          <label htmlFor="nexus-profile-role">Role</label>
          <input id="nexus-profile-role" value={user.role} readOnly />
          <label htmlFor="nexus-profile-email">Email</label>
          <input id="nexus-profile-email" type="email" value={user.isGuest ? "" : user.email} readOnly />
          <label htmlFor="nexus-profile-bio">About you</label>
          <textarea id="nexus-profile-bio" value={user.role === "Student" ? "Preparing for exams with NEXUS." : "Your knowledge workspace, powered by NEXUS."} readOnly />
          <div className="nexus-profile-form-actions">
            <button type="submit" className="is-primary" disabled={isSavingProfile}>{isSavingProfile ? "Saving…" : "Save changes"}</button>
            <button type="button" onClick={() => { setProfileName(user.name); setProfileError(""); setProfileMessage("Profile reset."); }}>Reset</button>
          </div>
          {(profileMessage || profileError) && <p className={`nexus-profile-feedback ${profileError ? "is-error" : ""}`} role="status">{profileError || profileMessage}</p>}
        </form>
      </aside>

      <aside className="nexus-ref-quick-launcher">
        {isQuickPanelOpen && (
          <div className="nexus-ref-quick-panel">
            <h2>Quick actions</h2>
            <div className="nexus-ref-quick-actions">
              <button type="button" onClick={() => { onOpenUpload(); setIsQuickPanelOpen(false); }}>{currentTab === "dashboard" ? <span className="nexus-ref-quick-glyph" aria-hidden="true">⬆</span> : <Upload aria-hidden="true" />}<span>Upload</span></button>
              <button type="button" onClick={() => selectTab("ai_chat")}>{currentTab === "dashboard" ? <span className="nexus-ref-quick-glyph" aria-hidden="true">＋</span> : <MessageSquareText aria-hidden="true" />}<span>New chat</span></button>
              <button type="button" onClick={() => selectTab("research_lab")}>{currentTab === "dashboard" ? <span className="nexus-ref-quick-glyph" aria-hidden="true">⌕</span> : <FlaskConical aria-hidden="true" />}<span>Research</span></button>
              <button type="button" onClick={() => selectTab("study_assistant")}>{currentTab === "dashboard" ? <span className="nexus-ref-quick-glyph" aria-hidden="true">✎</span> : <GraduationCap aria-hidden="true" />}<span>Study</span></button>
              <button type="button" onClick={() => selectTab("collections")}>{currentTab === "dashboard" ? <span className="nexus-ref-quick-glyph" aria-hidden="true">▣</span> : <FolderKanban aria-hidden="true" />}<span>Collection</span></button>
              <button type="button" onClick={() => selectTab("analytics")}>{currentTab === "dashboard" ? <span className="nexus-ref-quick-glyph" aria-hidden="true">◔</span> : <BarChart3 aria-hidden="true" />}<span>Analytics</span></button>
            </div>
            {currentTab !== "dashboard" && (
              <>
                <h2>All features</h2>
                <div className="nexus-ref-quick-features">
                  {features.map(({ id, label, icon: Icon }) => (
                    <button type="button" key={id} onClick={() => selectTab(id)}>
                      <Icon aria-hidden="true" />{label}
                    </button>
                  ))}
                </div>
                <div className="nexus-ref-quick-tools">
                  <button type="button" onClick={() => { onOpenSearch(); setIsQuickPanelOpen(false); }}><Search aria-hidden="true" />Search</button>
                  <button type="button" onClick={() => { onOpenNotifications(); setIsQuickPanelOpen(false); }}>
                    <Bell aria-hidden="true" />Notifications{unreadCount > 0 ? ` (${unreadCount})` : ""}
                  </button>
                  <button type="button" onClick={() => { onOpenProfile(); setIsQuickPanelOpen(false); }}><Settings aria-hidden="true" />Account settings</button>
                  <button type="button" onClick={() => { onOpenUpgrade(); setIsQuickPanelOpen(false); }}><span aria-hidden="true">✦</span>Upgrade</button>
                  <button
                    type="button"
                    onClick={() => {
                      if (user.isGuest) {
                        setConfirmAction("logout");
                        setIsProfileOpen(true);
                        setIsQuickPanelOpen(false);
                      } else {
                        onLogout();
                      }
                    }}
                  >
                    <LogOut aria-hidden="true" />{user.isGuest ? "End guest session" : `Sign out · ${user.name}`}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        <button
          type="button"
          className={`nexus-ref-fab ${currentTab === "home" ? "is-home" : ""}`}
          aria-label="More features"
          aria-expanded={isQuickPanelOpen}
          onClick={() => setIsQuickPanelOpen(open => !open)}
        >
          {isQuickPanelOpen ? "×" : "✦"}
        </button>
      </aside>
    </>
  );
};
