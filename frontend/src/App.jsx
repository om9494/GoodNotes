import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  Clock3,
  Download,
  FileText,
  Image as ImageIcon,
  Folder,
  Heart,
  Lightbulb,
  Menu,
  Moon,
  MoreHorizontal,
  Paperclip,
  Pin,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings2,
  Sparkles,
  Sun,
  Trash2,
  X,
} from "lucide-react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";
const COLORS = ["lavender", "peach", "mint", "blue", "cream"];
const CATEGORIES = ["Personal", "Work", "Ideas", "Journal"];
const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;
const MAX_ATTACHMENTS = 10;
const NOTE_TEMPLATES = [
  {
    id: "blank",
    name: "Blank note",
    description: "Start with an empty page.",
    title: "",
    content: "",
    category: "Personal",
  },
  {
    id: "meeting",
    name: "Meeting notes",
    description: "Capture the agenda, discussion, and next steps.",
    title: "Meeting notes",
    content: "Date:\n\nAttendees:\n\nAgenda:\n\nNotes:\n\nAction items:\n",
    category: "Work",
  },
  {
    id: "journal",
    name: "Daily journal",
    description: "Reflect on the day and what comes next.",
    title: "Daily journal",
    content: "Today:\n\nGratitude:\n\nHighlights:\n\nTomorrow:\n",
    category: "Journal",
  },
];

async function request(path, options = {}) {
  let response;
  const isFormData = options.body instanceof FormData;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: isFormData
        ? options.headers
        : { "Content-Type": "application/json", ...options.headers },
    });
  } catch {
    throw new Error("Can't reach the notes API. Start the backend and add your MongoDB Atlas URI to .env.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || `Request failed (${response.status}).`);
  }
  return response.status === 204 ? null : response.json();
}

function formatDate(value) {
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return `Today, ${date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function exportFilename(title, extension) {
  const safeTitle = (title.trim() || "Untitled note")
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-")
    .replace(/[. ]+$/g, "");
  return `${safeTitle || "Untitled note"}.${extension}`;
}

function exportMarkdown(note) {
  const title = note.title.trim() || "Untitled note";
  const markdown = `# ${title}\n\n**Category:** ${note.category}\n\n${note.content}\n`;
  const file = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = exportFilename(note.title, "md");
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportPdf(note) {
  const printWindow = window.open("", "_blank");
  if (!printWindow) return false;

  printWindow.opener = null;
  const printDocument = printWindow.document;
  printDocument.title = exportFilename(note.title, "pdf");

  const style = printDocument.createElement("style");
  style.textContent = `
    @page { margin: 20mm; }
    body { color: #24242d; font: 12pt/1.6 Arial, sans-serif; }
    main { max-width: 720px; margin: 0 auto; }
    h1 { margin: 0 0 8px; font-size: 24pt; }
    .metadata { margin: 0 0 28px; color: #666; font-size: 10pt; }
    .content { white-space: pre-wrap; overflow-wrap: anywhere; }
    @media screen { body { padding: 32px; } }
  `;
  printDocument.head.append(style);

  const main = printDocument.createElement("main");
  const title = printDocument.createElement("h1");
  title.textContent = note.title.trim() || "Untitled note";
  const metadata = printDocument.createElement("p");
  metadata.className = "metadata";
  metadata.textContent = note.category;
  const content = printDocument.createElement("div");
  content.className = "content";
  content.textContent = note.content;
  main.append(title, metadata, content);
  printDocument.body.replaceChildren(main);

  printWindow.focus();
  printWindow.setTimeout(() => printWindow.print(), 100);
  return true;
}

function formatFileSize(size) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function App() {
  const [theme, setTheme] = useState(() => (
    localStorage.getItem("goodnotes-theme") === "dark" ? "dark" : "light"
  ));
  const [notes, setNotes] = useState([]);
  const [activeView, setActiveView] = useState("all");
  const [activeCategory, setActiveCategory] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("updated");
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingIds, setSavingIds] = useState(() => new Set());
  const [uploading, setUploading] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false);
  const saveTimers = useRef(new Map());
  const pendingUpdates = useRef(new Map());
  const editVersions = useRef(new Map());
  const searchInput = useRef(null);
  const attachmentInput = useRef(null);
  const selectedNote = notes.find((note) => note._id === selectedId);
  const viewLabel = activeCategory || (
    activeView === "all" ? "All notes"
      : activeView === "favorites" ? "Favorites"
        : activeView === "archived" ? "Archive"
          : "Trash"
  );
  const pageHeading = activeCategory || (
    activeView === "all" ? "Your thoughts, in one place."
      : activeView === "favorites" ? "Your favorites."
        : activeView === "archived" ? "Tucked away."
          : "Recently deleted."
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("goodnotes-theme", theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      "content",
      theme === "dark" ? "#19191f" : "#f8f7f4"
    );
  }, [theme]);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    try {
      const [activeNotes, trashedNotes] = await Promise.all([
        request("/api/notes"),
        request("/api/notes/trash"),
      ]);
      setNotes([...activeNotes, ...trashedNotes]);
      setError("");
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotes();
    return () => saveTimers.current.forEach((timer) => clearTimeout(timer));
  }, [loadNotes]);

  useEffect(() => {
    function handleShortcut(event) {
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        setTemplatePickerOpen(true);
      } else if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInput.current?.focus();
      }
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const visibleNotes = useMemo(() => {
    const query = search.trim().toLowerCase();
    return notes.filter((note) => {
      if ((activeView === "trash") !== Boolean(note.trashed)) return false;
      if (activeView === "archived" ? !note.archived : activeView !== "trash" && note.archived) return false;
      if (activeView === "favorites" && !note.pinned) return false;
      if (activeCategory && note.category !== activeCategory) return false;
      return !query || `${note.title} ${note.content} ${note.category}`.toLowerCase().includes(query);
    }).sort((left, right) => {
      if (left.pinned !== right.pinned) return Number(right.pinned) - Number(left.pinned);
      if (sortBy === "title") return left.title.localeCompare(right.title);
      if (sortBy === "oldest") return new Date(left.updatedAt) - new Date(right.updatedAt);
      return new Date(right.updatedAt) - new Date(left.updatedAt);
    });
  }, [activeCategory, activeView, notes, search, sortBy]);

  async function createNote(template = NOTE_TEMPLATES[0]) {
    try {
      const note = await request("/api/notes", {
        method: "POST",
        body: JSON.stringify({
          title: template.title,
          content: template.content,
          category: template.category,
        }),
      });
      setNotes((current) => [note, ...current]);
      setSelectedId(note._id);
      setActiveView("all");
      setActiveCategory("");
      setTemplatePickerOpen(false);
      setError("");
    } catch (createError) {
      setTemplatePickerOpen(false);
      setError(createError.message);
    }
  }

  function updateNote(id, changes) {
    if (notes.find((note) => note._id === id)?.trashed) return;
    setNotes((current) =>
      current.map((note) => (note._id === id ? { ...note, ...changes } : note))
    );
    pendingUpdates.current.set(id, { ...pendingUpdates.current.get(id), ...changes });
    const version = (editVersions.current.get(id) || 0) + 1;
    editVersions.current.set(id, version);
    setSavingIds((current) => new Set(current).add(id));
    setError("");
    clearTimeout(saveTimers.current.get(id));
    saveTimers.current.set(id, setTimeout(async () => {
      saveTimers.current.delete(id);
      const updates = pendingUpdates.current.get(id);
      pendingUpdates.current.delete(id);
      const savingVersion = editVersions.current.get(id);
      try {
        const updated = await request(`/api/notes/${id}`, {
          method: "PATCH",
          body: JSON.stringify(updates),
        });
        if (editVersions.current.get(id) === savingVersion) {
          setNotes((current) =>
            current.map((note) =>
              note._id === id ? { ...updated, attachments: note.attachments ?? updated.attachments } : note
            )
          );
          setSavingIds((current) => {
            const next = new Set(current);
            next.delete(id);
            return next;
          });
        }
      } catch (saveError) {
        setError(saveError.message);
        if (!pendingUpdates.current.has(id)) {
          setSavingIds((current) => {
            const next = new Set(current);
            next.delete(id);
            return next;
          });
        }
      }
    }, 500));
  }

  async function deleteNote(note) {
    clearTimeout(saveTimers.current.get(note._id));
    saveTimers.current.delete(note._id);
    pendingUpdates.current.delete(note._id);
    setSavingIds((current) => {
      const next = new Set(current);
      next.delete(note._id);
      return next;
    });
    try {
      const trashedNote = await request(`/api/notes/${note._id}`, { method: "DELETE" });
      setNotes((current) =>
        current.map((item) =>
          item._id === note._id
            ? { ...trashedNote, attachments: item.attachments ?? trashedNote.attachments }
            : item
        )
      );
      setSelectedId(null);
      setMenuOpen(false);
      setError("");
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }

  async function restoreNote(note) {
    try {
      const restoredNote = await request(`/api/notes/${note._id}/restore`, { method: "POST" });
      setNotes((current) =>
        current.map((item) =>
          item._id === note._id
            ? { ...restoredNote, attachments: item.attachments ?? restoredNote.attachments }
            : item
        )
      );
      setSelectedId(null);
      setError("");
    } catch (restoreError) {
      setError(restoreError.message);
    }
  }

  async function permanentlyDeleteNote(note) {
    if (!window.confirm("Permanently delete this note and its attachments? This cannot be undone.")) return;
    try {
      await request(`/api/notes/${note._id}/permanent`, { method: "DELETE" });
      setNotes((current) => current.filter((item) => item._id !== note._id));
      setSelectedId(null);
      setError("");
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }

  function downloadNoteMarkdown(note) {
    exportMarkdown(note);
    setMenuOpen(false);
    setError("");
  }

  function printNoteAsPdf(note) {
    setMenuOpen(false);
    if (!exportPdf(note)) {
      setError("Allow pop-ups to export this note as a PDF.");
      return;
    }
    setError("");
  }

  async function uploadAttachment(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !selectedNote) return;

    const allowedTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowedTypes.includes(file.type)) {
      setEditorError("Choose a PDF or a JPEG, PNG, WebP, or GIF image.");
      return;
    }
    if (file.size > MAX_ATTACHMENT_SIZE) {
      setEditorError("Attachments must be 10 MB or smaller.");
      return;
    }
    if ((selectedNote.attachments?.length || 0) >= MAX_ATTACHMENTS) {
      setEditorError(`A note can have up to ${MAX_ATTACHMENTS} attachments.`);
      return;
    }

    setUploading(true);
    setEditorError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const updated = await request(`/api/notes/${selectedNote._id}/attachments`, {
        method: "POST",
        body,
      });
      setNotes((current) =>
        current.map((note) =>
          note._id === selectedNote._id
            ? { ...note, attachments: updated.attachments, updatedAt: updated.updatedAt }
            : note
        )
      );
    } catch (uploadError) {
      setEditorError(uploadError.message);
    } finally {
      setUploading(false);
    }
  }

  async function removeAttachment(attachment) {
    setEditorError("");
    try {
      const updated = await request(
        `/api/notes/${selectedNote._id}/attachments/${attachment.fileId}`,
        { method: "DELETE" }
      );
      setNotes((current) =>
        current.map((note) =>
          note._id === selectedNote._id
            ? { ...note, attachments: updated.attachments, updatedAt: updated.updatedAt }
            : note
        )
      );
    } catch (removeError) {
      setEditorError(removeError.message);
    }
  }

  const setView = (view) => {
    setActiveView(view);
    setActiveCategory("");
    setMobileNavOpen(false);
  };

  return (
    <div className="app-shell" data-theme={theme}>
      {mobileNavOpen && <button className="nav-scrim" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation" />}
      <aside className={`sidebar ${mobileNavOpen ? "sidebar-open" : ""}`}>
        <a className="brand" href="#" onClick={(event) => event.preventDefault()}>
          <span className="brand-mark"><BookOpen size={19} strokeWidth={2.2} /></span>
          <span>good<span className="brand-soft">notes</span></span>
        </a>

        <button className="new-note-button" onClick={() => setTemplatePickerOpen(true)}>
          <Plus size={18} strokeWidth={2.5} />
          <span>New note</span>
          <span className="shortcut">⌘ N</span>
        </button>

        <div className="nav-group">
          <p className="nav-label">YOUR SPACE</p>
          <button className={`nav-item ${activeView === "all" && !activeCategory ? "active" : ""}`} onClick={() => setView("all")}>
            <FileText size={17} /><span>All notes</span><span className="nav-count">{notes.filter((note) => !note.archived && !note.trashed).length}</span>
          </button>
          <button className={`nav-item ${activeView === "favorites" ? "active" : ""}`} onClick={() => setView("favorites")}>
            <Heart size={17} /><span>Favorites</span>
          </button>
          <button className={`nav-item ${activeView === "archived" ? "active" : ""}`} onClick={() => setView("archived")}>
            <Archive size={17} /><span>Archive</span>
          </button>
          <button className={`nav-item ${activeView === "trash" ? "active" : ""}`} onClick={() => setView("trash")}>
            <Trash2 size={17} /><span>Trash</span><span className="nav-count">{notes.filter((note) => note.trashed).length}</span>
          </button>
        </div>

        <div className="nav-group category-group">
          <div className="nav-label-row"><p className="nav-label">COLLECTIONS</p></div>
          {CATEGORIES.map((category, index) => (
            <button key={category} className={`nav-item category-item ${activeCategory === category ? "active" : ""}`} onClick={() => { setActiveCategory(category); setActiveView("all"); }}>
              <span className={`category-dot dot-${index}`} /><span>{category}</span>
            </button>
          ))}
        </div>

        <div className="sidebar-bottom">
          <div className="tip-card">
            <span className="tip-icon"><Lightbulb size={17} /></span>
            <p>A little note can go a long way.</p>
            <span>Keep your thoughts close ✨</span>
          </div>
          <div className="profile-button">
            <span className="avatar">O</span><span className="profile-copy"><strong>My workspace</strong><small>Personal space</small></span><MoreHorizontal size={18} />
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Menu size={20} /></button>
          <div className="breadcrumb"><span>My workspace</span><span className="crumb-slash">/</span><strong>{viewLabel}</strong></div>
          <div className="top-actions">
            <label className="search-box">
              <Search size={17} />
              <input ref={searchInput} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search notes..." />
              <kbd>⌘ K</kbd>
            </label>
            <button
              className="icon-button theme-toggle"
              onClick={() => setTheme((current) => current === "dark" ? "light" : "dark")}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              aria-pressed={theme === "dark"}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <span className="top-avatar">O</span>
          </div>
        </header>

        <section className="content-wrap">
          <div className="page-heading">
            <div>
              <div className="eyebrow"><Sparkles size={14} /> YOUR LITTLE CORNER OF THE INTERNET</div>
              <h1>{pageHeading}</h1>
              <p className="page-subtitle">{activeView === "archived" ? "The notes you’ve put away for another day." : activeView === "trash" ? "Restore a note or permanently remove it." : "Ideas, plans, and everything in between."}</p>
            </div>
            <button className="heading-new-button" onClick={() => setTemplatePickerOpen(true)}><Plus size={17} /> New note</button>
          </div>

          <div className="notes-toolbar">
            <div className="notes-count"><span>{search ? "SEARCH RESULTS" : activeView === "all" ? "RECENT NOTES" : activeView === "favorites" ? "SAVED FOR LATER" : activeView === "trash" ? "TRASH" : "ARCHIVED NOTES"}</span><b>{visibleNotes.length}</b></div>
            <label className="sort-button"><Clock3 size={15} /><select value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort notes"><option value="updated">Recently edited</option><option value="oldest">Oldest first</option><option value="title">Title A–Z</option></select><ChevronDown size={14} /></label>
          </div>

          {error && <div className="error-banner" role="alert"><span>{error}</span><button onClick={loadNotes} aria-label="Retry"><Settings2 size={16} /> Retry</button></div>}

          {loading ? (
            <div className="loading-grid">{[1, 2, 3, 4].map((item) => <div className="skeleton-card" key={item} />)}</div>
          ) : visibleNotes.length ? (
            <div className="notes-grid">
              {visibleNotes.map((note) => (
                <article key={note._id} className={`note-card card-${note.color}`} onClick={() => setSelectedId(note._id)} tabIndex={0} onKeyDown={(event) => event.key === "Enter" && setSelectedId(note._id)}>
                  <div className="card-topline"><span className={`card-category category-${note.category.toLowerCase()}`}>{note.category}</span>{note.pinned && <Pin size={14} className="pin-icon" fill="currentColor" />}</div>
                  <h2>{note.title || "Untitled note"}</h2>
                  <p className="card-excerpt">{note.content || "A blank page is full of possibilities..."}</p>
                  <div className="card-footer"><span>{formatDate(note.updatedAt)}</span><span className="card-footer-end">{note.attachments?.length > 0 && <span className="attachment-count"><Paperclip size={12} /> {note.attachments.length}</span>}<MoreHorizontal size={18} aria-hidden="true" /></span></div>
                </article>
              ))}
              {activeView !== "trash" && <button className="add-card" onClick={() => setTemplatePickerOpen(true)}><span className="add-card-icon"><Plus size={20} /></span><strong>Start a new thought</strong><span>Make a little room for an idea.</span></button>}
            </div>
          ) : (
            <div className="empty-state">
              <div className="empty-art"><span className="empty-sun" /><span className="empty-page"><FileText size={35} /></span><span className="empty-sparkle">✦</span></div>
              <h2>{search ? "No notes found" : activeView === "favorites" ? "Nothing saved just yet" : activeView === "archived" ? "All clear in here" : activeView === "trash" ? "Your trash is empty" : "A fresh page, just for you."}</h2>
              <p>{search ? "Try another search — your next great idea might be hiding." : activeView === "trash" ? "Deleted notes will stay here until you permanently remove them." : "The best ideas start somewhere. Make this your somewhere."}</p>
              {!search && activeView !== "archived" && activeView !== "trash" && <button className="primary-button" onClick={() => setTemplatePickerOpen(true)}><Plus size={17} /> Write your first note</button>}
            </div>
          )}
        </section>
      </main>

      {templatePickerOpen && (
        <div className="template-picker-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setTemplatePickerOpen(false)}>
          <section className="template-picker" role="dialog" aria-modal="true" aria-labelledby="template-picker-title">
            <div className="template-picker-heading">
              <div>
                <h2 id="template-picker-title">Start a new note</h2>
                <p>Choose a template or begin with a blank page.</p>
              </div>
              <button className="icon-button" onClick={() => setTemplatePickerOpen(false)} aria-label="Close template picker"><X size={19} /></button>
            </div>
            <div className="template-options">
              {NOTE_TEMPLATES.map((template, index) => (
                <button className="template-option" key={template.id} onClick={() => createNote(template)}>
                  <span className={`template-option-icon template-icon-${index}`}><FileText size={18} /></span>
                  <strong>{template.name}</strong>
                  <small>{template.description}</small>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {selectedNote && (
        <div className="editor-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setSelectedId(null)}>
          <section className="editor-panel" aria-label="Note editor">
            <div className="editor-toolbar">
              <button className="editor-back icon-button" onClick={() => setSelectedId(null)} aria-label="Close note"><ArrowLeft size={19} /></button>
              <div className="save-status">{selectedNote.trashed ? <><Trash2 size={14} /> In Trash</> : savingIds.has(selectedNote._id) ? <><span className="saving-dot" /> Saving…</> : <><Check size={14} /> Saved</>}</div>
              <div className="editor-actions">
                {selectedNote.trashed ? (
                  <>
                    <button className="icon-button" onClick={() => restoreNote(selectedNote)} aria-label="Restore note" title="Restore note"><RotateCcw size={18} /></button>
                    <button className="icon-button permanent-delete-button" onClick={() => permanentlyDeleteNote(selectedNote)} aria-label="Delete note permanently" title="Delete note permanently"><Trash2 size={18} /></button>
                  </>
                ) : (
                  <>
                    <button className={`icon-button ${selectedNote.pinned ? "is-pinned" : ""}`} onClick={() => updateNote(selectedNote._id, { pinned: !selectedNote.pinned })} aria-label={selectedNote.pinned ? "Unpin note" : "Pin note"}><Pin size={18} /></button>
                    <button className="icon-button" onClick={() => updateNote(selectedNote._id, { archived: !selectedNote.archived })} aria-label={selectedNote.archived ? "Unarchive note" : "Archive note"}><Archive size={18} /></button>
                    <div className="menu-wrap">
                      <button className="icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="More note actions"><MoreHorizontal size={20} /></button>
                      {menuOpen && <div className="note-menu">
                        <button onClick={() => downloadNoteMarkdown(selectedNote)}><Download size={15} /> Download Markdown</button>
                        <button onClick={() => printNoteAsPdf(selectedNote)}><Printer size={15} /> Export as PDF</button>
                        <button className="danger-action" onClick={() => deleteNote(selectedNote)}><Trash2 size={15} /> Move to Trash</button>
                      </div>}
                    </div>
                  </>
                )}
                <button className="icon-button close-editor" onClick={() => setSelectedId(null)} aria-label="Close editor"><X size={19} /></button>
              </div>
            </div>
            <div className="editor-meta">
              <span className="editor-date"><Clock3 size={13} /> Edited {formatDate(selectedNote.updatedAt)}</span>
              <label className="category-select"><Folder size={14} /><select value={selectedNote.category} disabled={selectedNote.trashed} onChange={(event) => updateNote(selectedNote._id, { category: event.target.value })}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select><ChevronDown size={13} /></label>
            </div>
            <div className="editor-writing">
              <input className="title-input" value={selectedNote.title} disabled={selectedNote.trashed} onChange={(event) => updateNote(selectedNote._id, { title: event.target.value })} placeholder="Give your note a title..." maxLength={160} autoFocus />
              <textarea className="content-input" value={selectedNote.content} disabled={selectedNote.trashed} onChange={(event) => updateNote(selectedNote._id, { content: event.target.value })} placeholder={"Start writing...\n\nEvery big thing starts with a little thought."} maxLength={20000} />
              <section className="attachments-section" aria-label="Note attachments">
                <div className="attachments-heading">
                  <span><Paperclip size={14} /> Attachments <span className="attachment-total">{selectedNote.attachments?.length || 0}</span></span>
                  <button
                    className="attach-button"
                    onClick={() => attachmentInput.current?.click()}
                    disabled={selectedNote.trashed || uploading || (selectedNote.attachments?.length || 0) >= MAX_ATTACHMENTS}
                  >
                    <Plus size={14} /> {uploading ? "Uploading…" : "Add file"}
                  </button>
                  <input
                    ref={attachmentInput}
                    className="attachment-input"
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,application/pdf,image/jpeg,image/png,image/webp,image/gif"
                    onChange={uploadAttachment}
                  />
                </div>
                {editorError && <p className="editor-error" role="alert">{editorError}</p>}
                {!!selectedNote.attachments?.length && (
                  <div className="attachments-grid">
                    {selectedNote.attachments.map((attachment) => {
                      const url = `${API_URL}/api/notes/${selectedNote._id}/attachments/${attachment.fileId}`;
                      const isImage = attachment.contentType.startsWith("image/");
                      return (
                        <div className="attachment-item" key={attachment.fileId}>
                          <a className="attachment-card" href={url} target="_blank" rel="noreferrer">
                            {isImage ? <img src={url} alt="" loading="lazy" /> : <span className="pdf-preview"><FileText size={20} /><small>PDF</small></span>}
                            <span className="attachment-copy"><strong title={attachment.filename}>{attachment.filename}</strong><small>{formatFileSize(attachment.size)}</small></span>
                          </a>
                          {!selectedNote.trashed && <button className="remove-attachment" onClick={() => removeAttachment(attachment)} aria-label={`Remove ${attachment.filename}`}><X size={14} /></button>}
                        </div>
                      );
                    })}
                  </div>
                )}
                <p className="attachment-hint">PDFs and photos · up to 10 MB each</p>
              </section>
              <div className="editor-bottom">
                <div className="color-picker" aria-label="Note color">{COLORS.map((color) => <button key={color} disabled={selectedNote.trashed} className={`color-swatch swatch-${color} ${selectedNote.color === color ? "selected" : ""}`} aria-label={`${color} note color`} onClick={() => updateNote(selectedNote._id, { color })} />)}</div>
                <span>{selectedNote.content.length} characters</span>
              </div>
            </div>
            <div className="editor-footer"><span><Sparkles size={14} /> A little space to think</span><span>Made for your ideas</span></div>
          </section>
        </div>
      )}
    </div>
  );
}

export default App;
