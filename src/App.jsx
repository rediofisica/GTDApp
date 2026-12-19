import React, { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from './lib/supabase';
import VoiceCommandFAB from './components/VoiceCommandFAB';
import MarkdownRenderer from './components/MarkdownRenderer';
import StatsView from './components/StatsView';
import BackupModal from './components/BackupModal';
import HelpModal from './components/HelpModal';
import ChecklistsView from './components/ChecklistsView';
import {
  Inbox, Kanban, CheckCircle2, Plus, Search,
  Moon, Sun, LogOut, Key, FolderPlus, Calendar, Trash2, Edit3, Check, X, SlidersHorizontal,
  Maximize2, Minimize2, Bookmark, BookmarkCheck, ExternalLink, Copy, RotateCcw,
  FolderArchive, Link2, EyeOff, Archive, CheckCheck, Folder, Play, CalendarPlus, CalendarCheck, Loader2,
  BarChart3, Database, HelpCircle, ListChecks, List
} from 'lucide-react';

const ALL_STATUSES = [
  'Inbox', 'Next Action', 'Action', 'In Progress', 'Someday', 'Waiting', 'Completado'
];

const KANBAN_COLUMNS = [
  { id: 'In Progress', label: 'In Progress', color: 'border-purple-500', dot: 'bg-purple-500' },
  { id: 'Next Action', label: 'Next Action', color: 'border-amber-500', dot: 'bg-amber-500' },
  { id: 'Action', label: 'Action', color: 'border-blue-500', dot: 'bg-blue-500' },
  { id: 'Waiting', label: 'Waiting', color: 'border-orange-500', dot: 'bg-orange-500' },
  { id: 'Someday', label: 'Someday', color: 'border-slate-400', dot: 'bg-slate-400' }
];

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState(() =>
    localStorage.getItem('theme') ? localStorage.getItem('theme') === 'dark' : false
  );

  const [tasks, setTasks] = useState([]);
  const [contexts, setContexts] = useState([]);
  const [projects, setProjects] = useState([]);
  const [links, setLinks] = useState([]);
  const [linksTableMissing, setLinksTableMissing] = useState(false);
  const [checklists, setChecklists] = useState([]);
  const [checklistsTableMissing, setChecklistsTableMissing] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [geminiModel, setGeminiModel] = useState(() =>
    localStorage.getItem('gemini_model') || 'gemini-3.8-flash'
  );

  // activeView can be: 'inbox' | 'kanban' | 'completed' | 'archived_projects' | 'links'
  const [activeView, setActiveView] = useState('kanban');

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterContext, setFilterContext] = useState('ALL');
  const [filterProject, setFilterProject] = useState('ALL');
  const [sortBy, setSortBy] = useState('created_at_desc');
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const carouselRef = useRef(null);
  const [activeCarouselCol, setActiveCarouselCol] = useState(0);
  const [expandedTaskId, setExpandedTaskId] = useState(null);
  const [expandedColumnId, setExpandedColumnId] = useState(null);
  const [isKanbanCompact, setIsKanbanCompact] = useState(
    () => localStorage.getItem('kanban_compact') === 'true'
  );

  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [isMetaModalOpen, setIsMetaModalOpen] = useState(false);
  const [showApiModal, setShowApiModal] = useState(false);
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showInboxReminderModal, setShowInboxReminderModal] = useState(false);
  const hasCheckedStartupInbox = useRef(false);

  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    status: 'Inbox',
    context_id: '',
    project_id: ''
  });

  const [newContextName, setNewContextName] = useState('');
  const [newProjectName, setNewProjectName] = useState('');

  // Links state
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [linkFilter, setLinkFilter] = useState('pending'); // 'all' | 'pending' | 'read'
  const [linkSearch, setLinkSearch] = useState('');
  const [copiedLinkId, setCopiedLinkId] = useState(null);

  // Google Calendar state
  const [googleProviderToken, setGoogleProviderToken] = useState(() =>
    localStorage.getItem('google_provider_token') || ''
  );
  const [calendarLinks, setCalendarLinks] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('gtd_calendar_links') || '{}');
    } catch {
      return {};
    }
  });
  const [calendarTask, setCalendarTask] = useState(null);
  const [calendarForm, setCalendarForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    time: '09:00',
    duration: '60',
    allDay: false
  });
  const [calendarSending, setCalendarSending] = useState(false);
  const [calendarSyncing, setCalendarSyncing] = useState(false);
  const [calendarFeedback, setCalendarFeedback] = useState(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session?.provider_token) {
        setGoogleProviderToken(session.provider_token);
        localStorage.setItem('google_provider_token', session.provider_token);
      }
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session?.provider_token) {
        setGoogleProviderToken(session.provider_token);
        localStorage.setItem('google_provider_token', session.provider_token);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session?.user) {
      fetchAllData();
    }
  }, [session]);

  const fetchAllData = async () => {
    setLoading(true);
    const userId = session.user.id;

    let [ctxRes, prjRes, tskRes, keyRes, linksRes, checklistsRes] = await Promise.all([
      supabase.from('contexts').select('*').order('name'),
      supabase.from('projects').select('*').order('name'),
      supabase.from('tasks').select('*').order('created_at', { ascending: false }),
      supabase.from('user_api_keys').select('api_key').eq('user_id', userId).single(),
      supabase.from('saved_links').select('*').order('created_at', { ascending: false }),
      supabase.from('checklists').select('*').order('created_at', { ascending: false })
    ]);

    // Handle contexts with active fallback from localStorage
    const archivedContextIds = JSON.parse(localStorage.getItem('archived_context_ids') || '[]');
    const processedContexts = (ctxRes.data || []).map(c => ({
      ...c,
      active: c.active !== undefined ? c.active : !archivedContextIds.includes(c.id)
    }));

    if (processedContexts.length === 0) {
      const { data: insertedCtx } = await supabase
        .from('contexts')
        .insert([
          { user_id: userId, name: 'Trabajo' },
          { user_id: userId, name: 'Casa' }
        ])
        .select();
      setContexts((insertedCtx || []).map(c => ({ ...c, active: true })));
    } else {
      setContexts(processedContexts);
    }

    const loadedTasks = tskRes.data || [];
    setProjects(prjRes.data || []);
    setTasks(loadedTasks);
    if (!hasCheckedStartupInbox.current) {
      hasCheckedStartupInbox.current = true;
      if (loadedTasks.some(t => t.status === 'Inbox')) {
        setShowInboxReminderModal(true);
      }
    }
    if (keyRes.data) setApiKey(keyRes.data.api_key);

    // Handle saved_links (table or localStorage fallback)
    if (linksRes.error) {
      setLinksTableMissing(true);
      const localLinks = JSON.parse(localStorage.getItem('saved_links') || '[]');
      setLinks(localLinks);
    } else {
      setLinksTableMissing(false);
      setLinks(linksRes.data || []);
    }

    // Handle checklists (table or localStorage fallback)
    if (checklistsRes.error) {
      setChecklistsTableMissing(true);
      const localChecklists = JSON.parse(localStorage.getItem('saved_checklists') || '[]');
      setChecklists(localChecklists);
    } else {
      setChecklistsTableMissing(false);
      setChecklists(checklistsRes.data || []);
    }

    setLoading(false);
  };

  const handleGoogleLogin = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        scopes: 'https://www.googleapis.com/auth/calendar.events'
      }
    });
  };

  const handleAuthorizeCalendar = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        scopes: 'https://www.googleapis.com/auth/calendar.events',
        queryParams: { access_type: 'offline', prompt: 'consent' }
      }
    });
  };

  const handleLogout = async () => {
    localStorage.removeItem('google_provider_token');
    setGoogleProviderToken('');
    hasCheckedStartupInbox.current = false;
    setShowInboxReminderModal(false);
    await supabase.auth.signOut();
  };

  const extractCalendarEventId = (saved) => {
    if (!saved) return null;
    if (typeof saved === 'object' && saved.eventId) return saved.eventId;
    const link = typeof saved === 'string' ? saved : saved.link;
    if (!link) return null;
    try {
      const eid = new URL(link).searchParams.get('eid');
      if (eid) {
        const decoded = atob(eid.replace(/-/g, '+').replace(/_/g, '/'));
        return decoded.split(' ')[0] || null;
      }
    } catch {
      return null;
    }
    return null;
  };

  const syncCalendarEvent = async (taskId, savedEntry) => {
    const eventId = extractCalendarEventId(savedEntry);
    const token = session?.provider_token || googleProviderToken;
    if (!eventId || !token) return;

    setCalendarSyncing(true);
    try {
      const response = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );

      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem('google_provider_token');
        setGoogleProviderToken('');
        setCalendarFeedback({
          type: 'auth',
          text: 'El token de Google Calendar caducó. Autoriza de nuevo para sincronizar los cambios.'
        });
        return;
      }

      if (response.status === 404) {
        setCalendarFeedback({
          type: 'error',
          text: 'Este evento ya no existe en tu Google Calendar (fue eliminado).'
        });
        return;
      }

      if (!response.ok) return;

      const data = await response.json();
      if (data.status === 'cancelled') {
        setCalendarFeedback({
          type: 'error',
          text: 'Este evento fue cancelado o eliminado en Google Calendar.'
        });
        return;
      }

      let updatedInfo = {
        ...(typeof savedEntry === 'object' ? savedEntry : { link: savedEntry }),
        eventId: data.id || eventId,
        link: data.htmlLink || (typeof savedEntry === 'string' ? savedEntry : savedEntry.link)
      };

      if (data.start?.date) {
        updatedInfo.allDay = true;
        updatedInfo.date = data.start.date;
        updatedInfo.time = '';
        updatedInfo.duration = '';
      } else if (data.start?.dateTime) {
        const startDt = new Date(data.start.dateTime);
        const yyyy = startDt.getFullYear();
        const mm = String(startDt.getMonth() + 1).padStart(2, '0');
        const dd = String(startDt.getDate()).padStart(2, '0');
        const hh = String(startDt.getHours()).padStart(2, '0');
        const min = String(startDt.getMinutes()).padStart(2, '0');

        let durationMin = 60;
        if (data.end?.dateTime) {
          durationMin = Math.max(1, Math.round((new Date(data.end.dateTime) - startDt) / 60000));
        }

        updatedInfo.allDay = false;
        updatedInfo.date = `${yyyy}-${mm}-${dd}`;
        updatedInfo.time = `${hh}:${min}`;
        updatedInfo.duration = String(durationMin);
      }

      setCalendarLinks(prev => {
        const updated = { ...prev, [taskId]: updatedInfo };
        localStorage.setItem('gtd_calendar_links', JSON.stringify(updated));
        return updated;
      });
    } catch {
      // Keep cached data if offline or network error
    } finally {
      setCalendarSyncing(false);
    }
  };

  const openCalendarModal = (task) => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const nextHour = String((now.getHours() + 1) % 24).padStart(2, '0');

    setCalendarTask(task);
    setCalendarForm({
      date: `${yyyy}-${mm}-${dd}`,
      time: `${nextHour}:00`,
      duration: '60',
      allDay: false
    });
    setCalendarFeedback(null);

    if (calendarLinks[task.id]) {
      syncCalendarEvent(task.id, calendarLinks[task.id]);
    }
  };

  const handleSendToGoogleCalendar = async (e) => {
    e.preventDefault();
    if (!calendarTask) return;

    const token = session?.provider_token || googleProviderToken;
    if (!token) {
      setCalendarFeedback({
        type: 'auth',
        text: 'Necesitas autorizar el acceso a Google Calendar para crear eventos automáticamente.'
      });
      return;
    }

    setCalendarSending(true);
    setCalendarFeedback(null);

    try {
      const ctxName = contextMap[calendarTask.context_id];
      const prjName = projectMap[calendarTask.project_id];
      const metaLine = [
        ctxName ? `@${ctxName}` : null,
        prjName ? `Proyecto: ${prjName}` : null,
        `Estado GTD: ${calendarTask.status}`
      ]
        .filter(Boolean)
        .join(' · ');

      const descriptionParts = [calendarTask.description, metaLine].filter(Boolean);

      let eventPayload;
      if (calendarForm.allDay) {
        const startDate = new Date(`${calendarForm.date}T00:00:00`);
        const endDate = new Date(startDate);
        endDate.setDate(endDate.getDate() + 1);
        const endStr = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;

        eventPayload = {
          summary: calendarTask.title,
          description: descriptionParts.join('\n\n'),
          start: { date: calendarForm.date },
          end: { date: endStr }
        };
      } else {
        const startDate = new Date(`${calendarForm.date}T${calendarForm.time}:00`);
        const endDate = new Date(startDate.getTime() + Number(calendarForm.duration) * 60000);
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

        eventPayload = {
          summary: calendarTask.title,
          description: descriptionParts.join('\n\n'),
          start: { dateTime: startDate.toISOString(), timeZone },
          end: { dateTime: endDate.toISOString(), timeZone }
        };
      }

      const response = await fetch(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(eventPayload)
        }
      );

      const data = await response.json();

      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem('google_provider_token');
        setGoogleProviderToken('');
        setCalendarFeedback({
          type: 'auth',
          text: 'El permiso o token de Google Calendar ha caducado. Vuelve a autorizarlo para continuar.'
        });
        return;
      }

      if (!response.ok) {
        throw new Error(data.error?.message || 'No se pudo crear el evento en Google Calendar');
      }

      if (data.htmlLink) {
        const eventInfo = {
          eventId: data.id,
          link: data.htmlLink,
          date: calendarForm.date,
          time: calendarForm.time,
          duration: calendarForm.duration,
          allDay: calendarForm.allDay
        };
        setCalendarLinks(prev => {
          const updated = { ...prev, [calendarTask.id]: eventInfo };
          localStorage.setItem('gtd_calendar_links', JSON.stringify(updated));
          return updated;
        });
      }

      setCalendarFeedback({
        type: 'success',
        text: 'Evento creado en tu Google Calendar.',
        link: data.htmlLink
      });
    } catch (err) {
      setCalendarFeedback({
        type: 'error',
        text: err.message
      });
    } finally {
      setCalendarSending(false);
    }
  };

  // Active / Archived subsets
  const activeContexts = useMemo(() => contexts.filter(c => c.active !== false), [contexts]);
  const archivedContexts = useMemo(() => contexts.filter(c => c.active === false), [contexts]);

  const activeProjects = useMemo(() => projects.filter(p => p.active !== false), [projects]);
  const archivedProjects = useMemo(() => projects.filter(p => p.active === false), [projects]);

  const openTaskModal = (task = null, defaultStatus = null) => {
    const defaultCtx = activeContexts.find(c => c.name.toLowerCase() === 'trabajo') || activeContexts[0] || contexts[0];
    if (task) {
      setEditingTask(task);
      setTaskForm({
        title: task.title,
        description: task.description,
        status: task.status,
        context_id: task.context_id,
        project_id: task.project_id || ''
      });
    } else {
      setEditingTask(null);
      setTaskForm({
        title: '',
        description: '',
        status: defaultStatus || (activeView === 'inbox' ? 'Inbox' : 'Next Action'),
        context_id: defaultCtx?.id || '',
        project_id: ''
      });
    }
    setIsTaskModalOpen(true);
  };

  const handleSaveTask = async (e) => {
    e.preventDefault();
    if (!taskForm.title.trim() || !taskForm.context_id) return;

    const payload = {
      user_id: session.user.id,
      title: taskForm.title.trim(),
      description: taskForm.description.trim(),
      status: taskForm.status,
      context_id: taskForm.context_id,
      project_id: taskForm.project_id || null
    };

    if (editingTask) {
      const { data, error } = await supabase
        .from('tasks')
        .update(payload)
        .eq('id', editingTask.id)
        .select()
        .single();
      if (!error && data) {
        setTasks(prev => prev.map(t => (t.id === data.id ? data : t)));
      }
    } else {
      const { data, error } = await supabase
        .from('tasks')
        .insert(payload)
        .select()
        .single();
      if (!error && data) {
        setTasks(prev => [data, ...prev]);
      }
    }
    setIsTaskModalOpen(false);
  };

  const handleStatusChange = async (taskId, newStatus) => {
    const previousTasks = [...tasks];
    setTasks(prev =>
      prev.map(t =>
        t.id === taskId
          ? {
              ...t,
              status: newStatus,
              completed_at: newStatus === 'Completado' ? new Date().toISOString() : null
            }
          : t
      )
    );

    const { data, error } = await supabase
      .from('tasks')
      .update({ status: newStatus })
      .eq('id', taskId)
      .select()
      .single();

    if (error) {
      setTasks(previousTasks);
    } else {
      setTasks(prev => prev.map(t => (t.id === data.id ? data : t)));
    }
  };

  const handleDescriptionChange = async (taskId, newDescription) => {
    const previousTasks = [...tasks];
    setTasks(prev =>
      prev.map(t => (t.id === taskId ? { ...t, description: newDescription } : t))
    );

    const { data, error } = await supabase
      .from('tasks')
      .update({ description: newDescription })
      .eq('id', taskId)
      .select()
      .single();

    if (error) {
      setTasks(previousTasks);
    } else if (data) {
      setTasks(prev => prev.map(t => (t.id === data.id ? data : t)));
    }
  };

  const handleDeleteTask = async (taskId) => {
    const { error } = await supabase.from('tasks').delete().eq('id', taskId);
    if (!error) {
      setTasks(prev => prev.filter(t => t.id !== taskId));
    }
  };

  // Context Management
  const handleAddContext = async (e) => {
    e.preventDefault();
    if (!newContextName.trim()) return;
    const { data, error } = await supabase
      .from('contexts')
      .insert({ user_id: session.user.id, name: newContextName.trim() })
      .select()
      .single();
    if (!error && data) {
      setContexts(prev => [...prev, { ...data, active: true }]);
      setNewContextName('');
    }
  };

  const handleToggleContextActive = async (contextId, newActive) => {
    setContexts(prev => prev.map(c => c.id === contextId ? { ...c, active: newActive } : c));

    // Try Supabase update
    await supabase.from('contexts').update({ active: newActive }).eq('id', contextId);

    // Also persist in localStorage for resilience
    const savedArchived = JSON.parse(localStorage.getItem('archived_context_ids') || '[]');
    let updated;
    if (!newActive) {
      updated = [...new Set([...savedArchived, contextId])];
    } else {
      updated = savedArchived.filter(id => id !== contextId);
    }
    localStorage.setItem('archived_context_ids', JSON.stringify(updated));
  };

  // Project Management
  const handleAddProject = async (e) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    const { data, error } = await supabase
      .from('projects')
      .insert({ user_id: session.user.id, name: newProjectName.trim(), active: true })
      .select()
      .single();
    if (!error && data) {
      setProjects(prev => [...prev, data]);
      setNewProjectName('');
    }
  };

  const handleToggleProjectActive = async (projectId, newActive) => {
    setProjects(prev => prev.map(p => p.id === projectId ? { ...p, active: newActive } : p));
    await supabase
      .from('projects')
      .update({ active: newActive })
      .eq('id', projectId);
  };

  const handleDeleteProject = async (projectId) => {
    if (!window.confirm('¿Seguro que deseas eliminar este proyecto? Las tareas asociadas mantendrán su estado pero quedarán sin proyecto.')) {
      return;
    }
    const { error } = await supabase.from('projects').delete().eq('id', projectId);
    if (!error) {
      setProjects(prev => prev.filter(p => p.id !== projectId));
      setTasks(prev => prev.map(t => t.project_id === projectId ? { ...t, project_id: null } : t));
    }
  };

  // Saved Links Management
  const handleAddLink = async (e) => {
    e.preventDefault();
    let url = newLinkUrl.trim();
    if (!url) return;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    let fallbackTitle = url;
    try {
      fallbackTitle = new URL(url).hostname.replace('www.', '');
    } catch {}

    const title = newLinkTitle.trim() || fallbackTitle;

    const newLinkItem = {
      id: crypto.randomUUID(),
      user_id: session?.user?.id,
      url,
      title,
      read: false,
      created_at: new Date().toISOString()
    };

    if (!linksTableMissing) {
      const { data, error } = await supabase
        .from('saved_links')
        .insert({
          user_id: session.user.id,
          url,
          title,
          read: false
        })
        .select()
        .single();

      if (!error && data) {
        setLinks(prev => [data, ...prev]);
      } else {
        setLinks(prev => [newLinkItem, ...prev]);
        localStorage.setItem('saved_links', JSON.stringify([newLinkItem, ...links]));
      }
    } else {
      setLinks(prev => [newLinkItem, ...prev]);
      localStorage.setItem('saved_links', JSON.stringify([newLinkItem, ...links]));
    }

    setNewLinkUrl('');
    setNewLinkTitle('');
  };

  const handleToggleLinkRead = async (linkId, currentRead) => {
    const updatedRead = !currentRead;
    setLinks(prev => prev.map(l => l.id === linkId ? { ...l, read: updatedRead } : l));
    if (!linksTableMissing) {
      await supabase.from('saved_links').update({ read: updatedRead }).eq('id', linkId);
    } else {
      const updated = links.map(l => l.id === linkId ? { ...l, read: updatedRead } : l);
      localStorage.setItem('saved_links', JSON.stringify(updated));
    }
  };

  const handleDeleteLink = async (linkId) => {
    setLinks(prev => prev.filter(l => l.id !== linkId));
    if (!linksTableMissing) {
      await supabase.from('saved_links').delete().eq('id', linkId);
    } else {
      const updated = links.filter(l => l.id !== linkId);
      localStorage.setItem('saved_links', JSON.stringify(updated));
    }
  };

  const handleCopyLink = (url, id) => {
    navigator.clipboard.writeText(url);
    setCopiedLinkId(id);
    setTimeout(() => setCopiedLinkId(null), 2000);
  };

  const handleCreateChecklist = async ({ title, content }) => {
    const nowIso = new Date().toISOString();
    const localItem = {
      id: crypto.randomUUID ? crypto.randomUUID() : `chk_${Date.now()}`,
      user_id: session?.user?.id,
      title,
      content: content || '',
      created_at: nowIso,
      updated_at: nowIso
    };

    if (!checklistsTableMissing && session?.user?.id) {
      const { data, error } = await supabase
        .from('checklists')
        .insert({
          user_id: session.user.id,
          title,
          content: content || ''
        })
        .select()
        .single();

      if (!error && data) {
        setChecklists(prev => [data, ...prev]);
        return;
      }
    }

    setChecklists(prev => {
      const updated = [localItem, ...prev];
      localStorage.setItem('saved_checklists', JSON.stringify(updated));
      return updated;
    });
  };

  const handleUpdateChecklist = async (id, patch) => {
    const nowIso = new Date().toISOString();
    setChecklists(prev => {
      const updated = prev.map(c =>
        c.id === id ? { ...c, ...patch, updated_at: nowIso } : c
      );
      if (checklistsTableMissing) {
        localStorage.setItem('saved_checklists', JSON.stringify(updated));
      }
      return updated;
    });

    if (!checklistsTableMissing) {
      await supabase
        .from('checklists')
        .update({ ...patch, updated_at: nowIso })
        .eq('id', id);
    }
  };

  const handleDeleteChecklist = async (id) => {
    setChecklists(prev => {
      const updated = prev.filter(c => c.id !== id);
      if (checklistsTableMissing) {
        localStorage.setItem('saved_checklists', JSON.stringify(updated));
      }
      return updated;
    });

    if (!checklistsTableMissing) {
      await supabase.from('checklists').delete().eq('id', id);
    }
  };

  const contextMap = useMemo(() => Object.fromEntries(contexts.map(c => [c.id, c.name])), [contexts]);
  const projectMap = useMemo(() => Object.fromEntries(projects.map(p => [p.id, p.name])), [projects]);

  const filteredAndSortedTasks = useMemo(() => {
    return tasks
      .filter(task => {
        const matchesSearch =
          task.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          task.description.toLowerCase().includes(searchQuery.toLowerCase());
        const matchesStatus = filterStatus === 'ALL' || task.status === filterStatus;
        const matchesContext = filterContext === 'ALL' || task.context_id === filterContext;
        const matchesProject =
          filterProject === 'ALL'
            ? true
            : filterProject === 'NONE'
            ? !task.project_id
            : task.project_id === filterProject;

        return matchesSearch && matchesStatus && matchesContext && matchesProject;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'created_at_desc':
            return new Date(b.created_at) - new Date(a.created_at);
          case 'created_at_asc':
            return new Date(a.created_at) - new Date(b.created_at);
          case 'name_asc':
            return a.title.localeCompare(b.title);
          case 'name_desc':
            return b.title.localeCompare(a.title);
          case 'status':
            return a.status.localeCompare(b.status);
          case 'context':
            return (contextMap[a.context_id] || '').localeCompare(contextMap[b.context_id] || '');
          case 'project':
            return (projectMap[a.project_id] || 'zzz').localeCompare(projectMap[b.project_id] || 'zzz');
          default:
            return 0;
        }
      });
  }, [tasks, searchQuery, filterStatus, filterContext, filterProject, sortBy, contextMap, projectMap]);

  const filteredLinks = useMemo(() => {
    return links
      .filter(link => {
        if (linkFilter === 'pending') return !link.read;
        if (linkFilter === 'read') return link.read;
        return true;
      })
      .filter(link => {
        if (!linkSearch.trim()) return true;
        const q = linkSearch.toLowerCase();
        return (
          (link.title && link.title.toLowerCase().includes(q)) ||
          (link.url && link.url.toLowerCase().includes(q))
        );
      });
  }, [links, linkFilter, linkSearch]);

  const handleDragStart = (e, taskId) => {
    e.dataTransfer.setData('text/plain', taskId);
  };

  const handleDrop = (e, targetStatus) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain');
    if (taskId) {
      handleStatusChange(taskId, targetStatus);
    }
  };

  const handleCarouselScroll = () => {
    if (!carouselRef.current) return;
    const scrollLeft = carouselRef.current.scrollLeft;
    const colWidth = carouselRef.current.clientWidth * 0.85;
    const index = Math.round(scrollLeft / colWidth);
    setActiveCarouselCol(index);
  };

  const scrollToColumn = (index) => {
    if (!carouselRef.current) return;
    const colElement = carouselRef.current.children[index];
    if (colElement) {
      colElement.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      setActiveCarouselCol(index);
    }
  };

  const inboxCount = tasks.filter(t => t.status === 'Inbox').length;
  const completedCount = tasks.filter(t => t.status === 'Completado').length;
  const archivedProjectsCount = archivedProjects.length;
  const pendingLinksCount = links.filter(l => !l.read).length;

  const activeFiltersCount =
    (filterContext !== 'ALL' ? 1 : 0) +
    (filterProject !== 'ALL' ? 1 : 0) +
    (filterStatus !== 'ALL' ? 1 : 0);

  if (!session && !loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 shadow-xl text-center">
          <div className="w-12 h-12 rounded-xl bg-indigo-600 flex items-center justify-center mx-auto mb-4 text-white font-bold text-xl">
            GTD
          </div>
          <h1 className="text-2xl font-bold mb-2">Flujo GTD & Kanban</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            Organiza tus tareas por contextos y proyectos con integración directa para Gemini AI.
          </p>
          <button
            onClick={handleGoogleLogin}
            className="w-full py-3.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-medium rounded-xl transition flex items-center justify-center gap-2 shadow-sm"
          >
            Iniciar sesión con Google
          </button>
        </div>
      </div>
    );
  }

  const visibleColumns = KANBAN_COLUMNS.filter(col => filterStatus === 'ALL' || col.id === filterStatus);

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 py-2.5 flex items-center justify-between gap-2 sticky top-0 z-30">
        <div className="flex items-center gap-3 xl:gap-4 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 font-bold text-base sm:text-lg tracking-tight shrink-0">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs sm:text-sm">
              GTD
            </span>
            <span className="truncate hidden sm:inline">Workspace</span>
          </div>

          <nav className="hidden lg:flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
            <button
              onClick={() => setActiveView('inbox')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeView === 'inbox'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <Inbox className="w-4 h-4"/>
              <span>Inbox</span>
              <span className="px-1.5 py-0.2 text-[11px] rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300">
                {inboxCount}
              </span>
            </button>

            <button
              onClick={() => setActiveView('kanban')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeView === 'kanban'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <Kanban className="w-4 h-4"/>
              <span>Tablero Activo</span>
            </button>

            <button
              onClick={() => setActiveView('completed')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeView === 'completed'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <CheckCircle2 className="w-4 h-4"/>
              <span>Completado</span>
              <span className="px-1.5 py-0.2 text-[11px] rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-300">
                {completedCount}
              </span>
            </button>

            <button
              onClick={() => setActiveView('archived_projects')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeView === 'archived_projects'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <FolderArchive className="w-4 h-4"/>
              <span>Proyectos finalizados</span>
              {archivedProjectsCount > 0 && (
                <span className="px-1.5 py-0.2 text-[11px] rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                  {archivedProjectsCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveView('links')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeView === 'links'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <Bookmark className="w-4 h-4"/>
              <span>Ver más tarde</span>
              {pendingLinksCount > 0 && (
                <span className="px-1.5 py-0.2 text-[11px] rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 font-semibold">
                  {pendingLinksCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveView('checklists')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeView === 'checklists'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <ListChecks className="w-4 h-4"/>
              <span>Listas de chequeo</span>
              {checklists.length > 0 && (
                <span className="px-1.5 py-0.2 text-[11px] rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                  {checklists.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveView('stats')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                activeView === 'stats'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-4 h-4"/>
              <span>Estadísticas</span>
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            onClick={() => openTaskModal()}
            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition shadow-sm"
          >
            <Plus className="w-4 h-4"/>
            <span>Nueva</span>
          </button>

          <button
            onClick={() => setIsMetaModalOpen(true)}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
            title="Gestionar Proyectos y Contextos"
          >
            <FolderPlus className="w-4 h-4"/>
          </button>

          <button
            onClick={() => setShowApiModal(true)}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
            title="API Key para Gemini"
          >
            <Key className="w-4 h-4 text-amber-500"/>
          </button>

          <button
            onClick={() => setShowBackupModal(true)}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
            title="Copia de seguridad local"
          >
            <Database className="w-4 h-4 text-emerald-500"/>
          </button>

          <button
            onClick={() => setDarkMode(!darkMode)}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
            title="Cambiar tema"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400"/> : <Moon className="w-4 h-4"/>}
          </button>

          <button
            onClick={() => setShowHelpModal(true)}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition"
            title="Ayuda y documentación"
          >
            <HelpCircle className="w-4 h-4 text-sky-500"/>
          </button>

          <button
            onClick={handleLogout}
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950/50 text-slate-600 dark:text-slate-400 hover:text-rose-600 transition"
            title="Cerrar sesión"
          >
            <LogOut className="w-4 h-4"/>
          </button>
        </div>
      </header>

      {/* Filter bar only for task views */}
      {['inbox', 'kanban', 'completed'].includes(activeView) && (
        <section className="bg-white/80 dark:bg-slate-900/80 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 py-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
              <input
                type="text"
                placeholder="Buscar tarea..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-100 dark:bg-slate-800 rounded-xl outline-none focus:ring-2 ring-indigo-500/50"
              />
            </div>

            {activeView === 'kanban' && (
              <button
                type="button"
                onClick={() => {
                  setIsKanbanCompact(prev => {
                    const next = !prev;
                    localStorage.setItem('kanban_compact', String(next));
                    return next;
                  });
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition shrink-0 ${
                  isKanbanCompact
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500/40 text-indigo-600 dark:text-indigo-300'
                    : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
                title="Alternar entre vista normal y vista resumida (solo títulos)"
              >
                <List className="w-3.5 h-3.5"/>
                <span className="hidden sm:inline">Vista resumida</span>
              </button>
            )}

            <button
              onClick={() => setShowMobileFilters(!showMobileFilters)}
              className={`md:hidden flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                activeFiltersCount > 0 || showMobileFilters
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500/40 text-indigo-600 dark:text-indigo-300'
                  : 'bg-slate-100 dark:bg-slate-800 border-transparent text-slate-600 dark:text-slate-300'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5"/>
              <span>Filtros</span>
              {activeFiltersCount > 0 && (
                <span className="px-1.5 py-0.2 bg-indigo-600 text-white rounded-full text-[10px]">
                  {activeFiltersCount}
                </span>
              )}
            </button>

            <div className="hidden md:flex items-center gap-2.5">
              <select
                value={filterContext}
                onChange={e => setFilterContext(e.target.value)}
                className="bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg text-xs outline-none"
              >
                <option value="ALL">Todos los contextos</option>
                {activeContexts.map(c => (
                  <option key={c.id} value={c.id}>@{c.name}</option>
                ))}
              </select>

              <select
                value={filterProject}
                onChange={e => setFilterProject(e.target.value)}
                className="bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg text-xs outline-none"
              >
                <option value="ALL">Todos los proyectos</option>
                <option value="NONE">Sin proyecto</option>
                {activeProjects.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>

              {activeView === 'kanban' && (
                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value)}
                  className="bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg text-xs outline-none"
                >
                  <option value="ALL">Todos los estados</option>
                  {KANBAN_COLUMNS.map(col => (
                    <option key={col.id} value={col.id}>{col.label}</option>
                  ))}
                </select>
              )}

              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value)}
                className="bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg text-xs outline-none"
              >
                <option value="created_at_desc">Más recientes</option>
                <option value="created_at_asc">Más antiguas</option>
                <option value="name_asc">Nombre (A-Z)</option>
                <option value="name_desc">Nombre (Z-A)</option>
                <option value="context">Contexto</option>
                <option value="project">Proyecto</option>
              </select>
            </div>
          </div>

          {showMobileFilters && (
            <div className="md:hidden grid grid-cols-2 gap-2 pt-2.5 mt-2 border-t border-slate-200 dark:border-slate-800">
              <select
                value={filterContext}
                onChange={e => setFilterContext(e.target.value)}
                className="bg-slate-100 dark:bg-slate-800 px-2.5 py-2 rounded-lg text-xs outline-none"
              >
                <option value="ALL">Contexto: Activos</option>
                {activeContexts.map(c => (
                  <option key={c.id} value={c.id}>@{c.name}</option>
                ))}
              </select>

              <select
                value={filterProject}
                onChange={e => setFilterProject(e.target.value)}
                className="bg-slate-100 dark:bg-slate-800 px-2.5 py-2 rounded-lg text-xs outline-none"
              >
                <option value="ALL">Proyecto: Activos</option>
                <option value="NONE">Sin proyecto</option>
                {activeProjects.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="bg-slate-100 dark:bg-slate-800 px-2.5 py-2 rounded-lg text-xs outline-none"
              >
                <option value="ALL">Estado: Todos</option>
                {KANBAN_COLUMNS.map(col => (
                  <option key={col.id} value={col.id}>{col.label}</option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value)}
                className="bg-slate-100 dark:bg-slate-800 px-2.5 py-2 rounded-lg text-xs outline-none"
              >
                <option value="created_at_desc">Orden: Recientes</option>
                <option value="created_at_asc">Orden: Antiguas</option>
                <option value="name_asc">Orden: A - Z</option>
                <option value="context">Orden: Contexto</option>
                <option value="project">Orden: Proyecto</option>
              </select>
            </div>
          )}
        </section>
      )}

      <main className="flex-1 p-3 sm:p-6 pb-28 md:pb-24 overflow-x-hidden">
        {activeView === 'inbox' && (
          <div className="max-w-4xl mx-auto space-y-2.5">
            <div className="flex items-center justify-between mb-3 px-1">
              <div>
                <h2 className="text-base sm:text-lg font-semibold">Bandeja de Entrada (Inbox)</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Procesa tus capturas y asígnales su estado correspondiente.
                </p>
              </div>
              <button
                onClick={() => openTaskModal(null, 'Inbox')}
                className="text-xs bg-indigo-600 text-white px-3 py-2 rounded-xl hover:bg-indigo-500 shrink-0 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Capturar</span>
              </button>
            </div>

            {filteredAndSortedTasks.filter(t => t.status === 'Inbox').length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-400">
                Inbox Zero. No tienes tareas pendientes de procesar.
              </div>
            ) : (
              filteredAndSortedTasks
                .filter(t => t.status === 'Inbox')
                .map(task => (
                  <TaskRowCard
                    key={task.id}
                    task={task}
                    contextName={contextMap[task.context_id]}
                    projectName={projectMap[task.project_id]}
                    onStatusChange={handleStatusChange}
                    onDescriptionChange={handleDescriptionChange}
                    onEdit={() => openTaskModal(task)}
                    onDelete={() => handleDeleteTask(task.id)}
                  />
                ))
            )}
          </div>
        )}

        {activeView === 'kanban' && (
          <div>
            {!expandedColumnId && (
              <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pb-2.5 px-1">
                {visibleColumns.map((col, idx) => {
                  const count = filteredAndSortedTasks.filter(t => t.status === col.id).length;
                  const isCurrent = activeCarouselCol === idx;
                  return (
                    <button
                      key={col.id}
                      onClick={() => scrollToColumn(idx)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium shrink-0 transition ${
                        isCurrent
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${col.dot}`} />
                      <span>{col.label}</span>
                      <span className="opacity-75">({count})</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div
              ref={carouselRef}
              onScroll={handleCarouselScroll}
              className={
                expandedColumnId
                  ? 'flex flex-col w-full pb-4'
                  : 'flex lg:grid lg:grid-cols-5 gap-3.5 overflow-x-auto lg:overflow-visible snap-x snap-mandatory no-scrollbar pb-4'
              }
            >
              {(expandedColumnId
                ? visibleColumns.filter(col => col.id === expandedColumnId)
                : visibleColumns
              ).map((col, colIndex) => {
                const colTasks = filteredAndSortedTasks.filter(t => t.status === col.id);
                const isColExpanded = expandedColumnId === col.id;
                const isRightCol = !isColExpanded && colIndex >= 3;

                return (
                  <div
                    key={col.id}
                    onDragOver={e => e.preventDefault()}
                    onDrop={e => handleDrop(e, col.id)}
                    className={`${
                      isColExpanded
                        ? 'w-full'
                        : 'w-[86vw] sm:w-[340px] lg:w-auto shrink-0 snap-center'
                    } bg-slate-200/70 dark:bg-slate-900/70 rounded-2xl p-3 flex flex-col min-h-[65vh] border border-slate-200/80 dark:border-slate-800/80`}
                  >
                    <div className={`flex items-center justify-between gap-2 pb-2.5 mb-3 border-b-2 ${col.color}`}>
                      <button
                        type="button"
                        onClick={() => setExpandedColumnId(isColExpanded ? null : col.id)}
                        className="flex items-center gap-2 text-left group/colheader cursor-pointer"
                        title={isColExpanded ? 'Volver a mostrar las 5 columnas' : `Ampliar columna ${col.label} a pantalla completa`}
                      >
                        <span className="font-semibold text-sm group-hover/colheader:text-indigo-600 dark:group-hover/colheader:text-indigo-400 transition">
                          {col.label}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 font-medium">
                          {colTasks.length}
                        </span>
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => openTaskModal(null, col.id)}
                          className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-indigo-600 dark:hover:bg-indigo-600 text-slate-700 dark:text-slate-200 hover:text-white dark:hover:text-white border border-slate-300 dark:border-slate-700 font-medium transition shadow-xs active:scale-95"
                          title={`Añadir tarea a ${col.label}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span className="text-[11px] font-semibold">Añadir</span>
                        </button>
                        {isColExpanded && (
                          <button
                            type="button"
                            onClick={() => setExpandedColumnId(null)}
                            className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition shadow-xs active:scale-95"
                            title="Cerrar columna ampliada y volver a las 5 columnas"
                          >
                            <Minimize2 className="w-3.5 h-3.5" />
                            <span className="text-[11px] font-semibold">Ver todas</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5 flex-1 relative">
                      {colTasks.length === 0 ? (
                        <div
                          onClick={() => openTaskModal(null, col.id)}
                          className="h-32 flex flex-col items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-indigo-500 dark:hover:text-indigo-400 border border-dashed border-slate-300 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500/50 rounded-xl cursor-pointer transition p-4 text-center group"
                        >
                          <span>Sin tareas en {col.label}</span>
                          <span className="text-indigo-600 dark:text-indigo-400 font-medium flex items-center gap-1 group-hover:underline">
                            <Plus className="w-3.5 h-3.5" /> Añadir tarea aquí
                          </span>
                        </div>
                      ) : (
                        colTasks.map(task => {
                          const isExpanded = expandedTaskId === task.id;
                          const isCompactCard = isKanbanCompact && !isExpanded;

                          if (isCompactCard) {
                            return (
                              <div
                                key={task.id}
                                draggable
                                onDragStart={e => handleDragStart(e, task.id)}
                                onClick={() => setExpandedTaskId(task.id)}
                                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:border-indigo-500/60 px-3 py-2 shadow-xs transition-all duration-150 cursor-pointer"
                                title="Clic para abrir y expandir esta tarea"
                              >
                                <h3 className="font-medium text-xs sm:text-sm leading-snug text-slate-900 dark:text-slate-100">
                                  {task.title}
                                </h3>
                              </div>
                            );
                          }

                          return (
                            <div
                              key={task.id}
                              draggable
                              onDragStart={e => handleDragStart(e, task.id)}
                              onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                              className={`bg-white dark:bg-slate-900 rounded-xl border transition-all duration-200 cursor-pointer flex flex-col justify-between gap-3 ${
                                isExpanded
                                  ? `p-4 shadow-2xl ring-2 ring-indigo-500/70 border-indigo-500 relative z-30 ${
                                      isColExpanded
                                        ? 'w-full'
                                        : isRightCol
                                        ? 'lg:w-[145%] lg:min-w-[320px] lg:max-w-md lg:-translate-x-[31%]'
                                        : 'lg:w-[145%] lg:min-w-[320px] lg:max-w-md'
                                    }`
                                  : 'p-3.5 shadow-sm border-slate-200/80 dark:border-slate-800 hover:border-indigo-500/60 relative'
                              }`}
                            >
                              <div>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-1.5 flex-1">
                                    <h3 className="font-semibold text-sm leading-snug text-slate-900 dark:text-slate-100">
                                      {task.title}
                                    </h3>
                                  </div>
                                  <div
                                    className="flex items-center gap-1 shrink-0"
                                    onClick={e => e.stopPropagation()}
                                  >
                                    <button
                                      onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                                      className={`p-1.5 rounded-lg transition ${
                                        isExpanded
                                          ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/70'
                                          : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                      }`}
                                      title={isExpanded ? 'Contraer vista' : 'Ampliar tarjeta'}
                                    >
                                      {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                                    </button>
                                    <button
                                      onClick={() => openCalendarModal(task)}
                                      className={`p-1.5 rounded-lg active:bg-slate-100 dark:active:bg-slate-800 transition ${
                                        calendarLinks[task.id]
                                          ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                                          : 'text-slate-400 hover:text-sky-500'
                                      }`}
                                      title={calendarLinks[task.id] ? 'Ver evento en Google Calendar' : 'Enviar a Google Calendar'}
                                    >
                                      {calendarLinks[task.id] ? (
                                        <CalendarCheck className="w-3.5 h-3.5" />
                                      ) : (
                                        <CalendarPlus className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <button
                                      onClick={() => openTaskModal(task)}
                                      className="p-1.5 text-slate-400 hover:text-indigo-500 rounded-lg active:bg-slate-100 dark:active:bg-slate-800"
                                      title="Editar tarea"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    {task.status === 'In Progress' ? (
                                      <button
                                        onClick={() => handleStatusChange(task.id, 'Completado')}
                                        className="p-1.5 text-slate-400 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg active:bg-slate-100 dark:active:bg-slate-800 transition"
                                        title="Marcar como Completado"
                                      >
                                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                                      </button>
                                    ) : (
                                      <button
                                        onClick={() => handleStatusChange(task.id, 'In Progress')}
                                        className="p-1.5 text-slate-400 hover:text-purple-600 dark:hover:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 rounded-lg active:bg-slate-100 dark:active:bg-slate-800 transition"
                                        title="Pasar a In Progress"
                                      >
                                        <Play className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {task.description && (
                                  <div className="mt-2 pt-1 border-t border-slate-100 dark:border-slate-800/60">
                                    <MarkdownRenderer
                                      content={task.description}
                                      className={isExpanded ? '' : 'line-clamp-3'}
                                      onToggleContent={(newDesc) => handleDescriptionChange(task.id, newDesc)}
                                    />
                                    {!isExpanded && task.description.length > 80 && (
                                      <span className="text-[10px] text-indigo-500 dark:text-indigo-400 font-medium inline-flex items-center gap-0.5 mt-1">
                                        <Maximize2 className="w-2.5 h-2.5" /> Clic para ampliar
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div
                                className="space-y-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80"
                                onClick={e => e.stopPropagation()}
                              >
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 font-medium">
                                    @{contextMap[task.context_id] || 'General'}
                                  </span>
                                  {task.project_id && (
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 font-medium truncate max-w-[160px]">
                                      📁 {projectMap[task.project_id]}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center justify-between text-xs text-slate-400">
                                  <span className="text-[11px]">{new Date(task.created_at).toLocaleDateString()}</span>
                                  <select
                                    value={task.status}
                                    onChange={e => handleStatusChange(task.id, e.target.value)}
                                    className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg px-2 py-1 text-xs font-medium outline-none"
                                  >
                                    {ALL_STATUSES.map(st => (
                                      <option key={st} value={st}>{st}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeView === 'completed' && (
          <div className="max-w-4xl mx-auto space-y-2.5">
            <div className="mb-3 px-1">
              <h2 className="text-base sm:text-lg font-semibold">Tareas Completadas</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Registro histórico con fechas de creación y finalización.
              </p>
            </div>

            {filteredAndSortedTasks.filter(t => t.status === 'Completado').length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-400">
                No hay tareas completadas que coincidan con los filtros.
              </div>
            ) : (
              filteredAndSortedTasks
                .filter(t => t.status === 'Completado')
                .map(task => (
                  <TaskRowCard
                    key={task.id}
                    task={task}
                    contextName={contextMap[task.context_id]}
                    projectName={projectMap[task.project_id]}
                    onStatusChange={handleStatusChange}
                    onDescriptionChange={handleDescriptionChange}
                    onEdit={() => openTaskModal(task)}
                    onDelete={() => handleDeleteTask(task.id)}
                  />
                ))
            )}
          </div>
        )}

        {/* View: Proyectos Finalizados / Archivados */}
        {activeView === 'archived_projects' && (
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="flex items-center justify-between mb-3 px-1">
              <div>
                <h2 className="text-base sm:text-lg font-semibold flex items-center gap-2">
                  <FolderArchive className="w-5 h-5 text-indigo-500"/>
                  Proyectos Finalizados
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Proyectos archivados que ya no se muestran en los selectores de notas. Puedes reactivarlos en cualquier momento.
                </p>
              </div>
              <button
                onClick={() => setIsMetaModalOpen(true)}
                className="text-xs bg-indigo-600 text-white px-3 py-2 rounded-xl hover:bg-indigo-500 shrink-0 flex items-center gap-1.5"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Gestionar Proyectos</span>
              </button>
            </div>

            {archivedProjects.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-2xl p-12 text-center text-sm text-slate-400 space-y-2">
                <FolderArchive className="w-8 h-8 mx-auto text-slate-400 opacity-60"/>
                <p className="font-medium text-slate-500 dark:text-slate-300">No hay proyectos finalizados</p>
                <p className="text-xs text-slate-400">
                  Cuando finalices o archives un proyecto desde el gestor de proyectos, se guardará aquí.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {archivedProjects.map(project => {
                  const projectTasks = tasks.filter(t => t.project_id === project.id);
                  const completedProjTasks = projectTasks.filter(t => t.status === 'Completado');

                  return (
                    <div
                      key={project.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs hover:border-indigo-500/40 transition flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <Folder className="w-4 h-4 text-slate-400"/>
                            {project.name}
                          </h3>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500">
                            Archivado
                          </span>
                        </div>
                        {project.description && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {project.description}
                          </p>
                        )}
                        <div className="flex items-center gap-3 text-xs text-slate-400 pt-1">
                          <span>
                            Tareas: <strong>{completedProjTasks.length}</strong> / {projectTasks.length} completadas
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 gap-2">
                        <span className="text-[11px] text-slate-400">
                          {new Date(project.created_at).toLocaleDateString()}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => handleToggleProjectActive(project.id, true)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-600 hover:text-white dark:hover:bg-indigo-600 dark:hover:text-white text-xs font-medium transition"
                            title="Reactivar proyecto"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reactivar</span>
                          </button>
                          <button
                            onClick={() => handleDeleteProject(project.id)}
                            className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition"
                            title="Eliminar proyecto definitivamente"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* View: Ver Más Tarde (Enlaces) */}
        {activeView === 'links' && (
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2 px-1">
              <div>
                <h2 className="text-base sm:text-lg font-semibold flex items-center gap-2">
                  <Bookmark className="w-5 h-5 text-indigo-500"/>
                  Ver Más Tarde (Enlaces)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Guarda enlaces, artículos, vídeos o recursos web para revisarlos con calma.
                </p>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300 font-medium self-start sm:self-auto">
                {pendingLinksCount} pendientes
              </span>
            </div>

            {/* Quick add link form */}
            <form
              onSubmit={handleAddLink}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-col sm:flex-row items-center gap-2.5"
            >
              <div className="relative flex-1 w-full">
                <Link2 className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
                <input
                  type="text"
                  required
                  placeholder="Pegar URL (ej. https://articulo.com)..."
                  value={newLinkUrl}
                  onChange={e => setNewLinkUrl(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm bg-slate-100 dark:bg-slate-800 rounded-xl outline-none focus:ring-2 ring-indigo-500"
                />
              </div>
              <input
                type="text"
                placeholder="Título o nota (opcional)..."
                value={newLinkTitle}
                onChange={e => setNewLinkTitle(e.target.value)}
                className="w-full sm:w-64 px-3 py-2 text-sm bg-slate-100 dark:bg-slate-800 rounded-xl outline-none focus:ring-2 ring-indigo-500"
              />
              <button
                type="submit"
                className="w-full sm:w-auto px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-medium rounded-xl text-sm transition shrink-0 flex items-center justify-center gap-1.5 shadow-xs"
              >
                <Plus className="w-4 h-4"/>
                <span>Guardar enlace</span>
              </button>
            </form>

            {/* Controls: Search & Tabs */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
                <input
                  type="text"
                  placeholder="Buscar entre enlaces guardados..."
                  value={linkSearch}
                  onChange={e => setLinkSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl outline-none"
                />
              </div>

              <div className="flex items-center gap-1 bg-slate-200/80 dark:bg-slate-900 p-1 rounded-xl self-start sm:self-auto">
                <button
                  onClick={() => setLinkFilter('pending')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                    linkFilter === 'pending'
                      ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Pendientes ({links.filter(l => !l.read).length})
                </button>
                <button
                  onClick={() => setLinkFilter('read')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                    linkFilter === 'read'
                      ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Vistos ({links.filter(l => l.read).length})
                </button>
                <button
                  onClick={() => setLinkFilter('all')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                    linkFilter === 'all'
                      ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Todos ({links.length})
                </button>
              </div>
            </div>

            {/* Links list */}
            {filteredLinks.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 rounded-2xl p-12 text-center text-sm text-slate-400 space-y-2">
                <Bookmark className="w-8 h-8 mx-auto text-slate-400 opacity-60"/>
                <p className="font-medium text-slate-500 dark:text-slate-300">
                  {linkFilter === 'read' ? 'No hay enlaces vistos' : 'No hay enlaces pendientes'}
                </p>
                <p className="text-xs text-slate-400">
                  Pega una URL arriba para guardarla y revisarla más tarde.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredLinks.map(link => (
                  <div
                    key={link.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-indigo-500/40 transition shadow-xs"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`font-semibold text-sm hover:underline flex items-center gap-1.5 truncate ${
                            link.read
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-slate-100 text-indigo-600 dark:text-indigo-400'
                          }`}
                        >
                          <span className="truncate">{link.title || link.url}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-70" />
                        </a>
                      </div>
                      <p className="text-xs text-slate-400 font-mono truncate max-w-xl">
                        {link.url}
                      </p>
                      <div className="flex items-center gap-3 text-[11px] text-slate-400 pt-0.5">
                        <span>Guardado: {new Date(link.created_at).toLocaleDateString()}</span>
                        {link.read && (
                          <span className="text-emerald-500 font-medium">Revisado</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 dark:border-slate-800">
                      <button
                        onClick={() => handleCopyLink(link.url, link.id)}
                        className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        title="Copiar enlace"
                      >
                        {copiedLinkId === link.id ? (
                          <Check className="w-4 h-4 text-emerald-500"/>
                        ) : (
                          <Copy className="w-4 h-4"/>
                        )}
                      </button>

                      <button
                        onClick={() => handleToggleLinkRead(link.id, link.read)}
                        className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                          link.read
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white'
                        }`}
                        title={link.read ? 'Marcar como no leído' : 'Marcar como leído'}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{link.read ? 'Visto' : 'Marcar visto'}</span>
                      </button>

                      <button
                        onClick={() => handleDeleteLink(link.id)}
                        className="p-2 text-slate-400 hover:text-rose-500 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30 transition"
                        title="Eliminar enlace"
                      >
                        <Trash2 className="w-4 h-4"/>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeView === 'checklists' && (
          <ChecklistsView
            checklists={checklists}
            checklistsTableMissing={checklistsTableMissing}
            onCreateChecklist={handleCreateChecklist}
            onUpdateChecklist={handleUpdateChecklist}
            onDeleteChecklist={handleDeleteChecklist}
          />
        )}

        {activeView === 'stats' && (
          <StatsView
            tasks={tasks}
            contexts={contexts}
            projects={projects}
            links={links}
            onNavigate={setActiveView}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (7 tabs) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 z-30 grid grid-cols-7 py-1 pb-safe">
        <button
          onClick={() => setActiveView('inbox')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition ${
            activeView === 'inbox'
              ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <div className="relative">
            <Inbox className="w-5 h-5"/>
            {inboxCount > 0 && (
              <span className="absolute -top-1 -right-2 px-1 text-[9px] rounded-full bg-indigo-600 text-white font-bold leading-tight">
                {inboxCount}
              </span>
            )}
          </div>
          <span className="text-[10px] truncate max-w-[60px]">Inbox</span>
        </button>

        <button
          onClick={() => setActiveView('kanban')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition ${
            activeView === 'kanban'
              ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Kanban className="w-5 h-5"/>
          <span className="text-[10px] truncate max-w-[60px]">Tablero</span>
        </button>

        <button
          onClick={() => setActiveView('completed')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition ${
            activeView === 'completed'
              ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <div className="relative">
            <CheckCircle2 className="w-5 h-5"/>
            {completedCount > 0 && (
              <span className="absolute -top-1 -right-2 px-1 text-[9px] rounded-full bg-emerald-600 text-white font-bold leading-tight">
                {completedCount}
              </span>
            )}
          </div>
          <span className="text-[10px] truncate max-w-[60px]">Hechas</span>
        </button>

        <button
          onClick={() => setActiveView('archived_projects')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition ${
            activeView === 'archived_projects'
              ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <div className="relative">
            <FolderArchive className="w-5 h-5"/>
            {archivedProjectsCount > 0 && (
              <span className="absolute -top-1 -right-2 px-1 text-[9px] rounded-full bg-slate-500 text-white font-bold leading-tight">
                {archivedProjectsCount}
              </span>
            )}
          </div>
          <span className="text-[10px] truncate max-w-[60px]">Proyectos</span>
        </button>

        <button
          onClick={() => setActiveView('links')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition ${
            activeView === 'links'
              ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <div className="relative">
            <Bookmark className="w-5 h-5"/>
            {pendingLinksCount > 0 && (
              <span className="absolute -top-1 -right-2 px-1 text-[9px] rounded-full bg-amber-500 text-white font-bold leading-tight">
                {pendingLinksCount}
              </span>
            )}
          </div>
          <span className="text-[10px] truncate max-w-[60px]">Enlaces</span>
        </button>

        <button
          onClick={() => setActiveView('checklists')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition ${
            activeView === 'checklists'
              ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <ListChecks className="w-5 h-5"/>
          <span className="text-[10px] truncate max-w-[60px]">Chequeo</span>
        </button>

        <button
          onClick={() => setActiveView('stats')}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition ${
            activeView === 'stats'
              ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <BarChart3 className="w-5 h-5"/>
          <span className="text-[10px] truncate max-w-[60px]">Stats</span>
        </button>
      </nav>

      {/* Task Modal */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 z-50">
          <div className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl w-full h-[80vh] p-5 sm:p-6 shadow-2xl flex flex-col overflow-y-auto">
            <div className="flex items-center justify-between mb-4 shrink-0">
              <h3 className="font-bold text-lg">
                {editingTask ? 'Editar Tarea' : 'Nueva Tarea GTD'}
              </h3>
              <button onClick={() => setIsTaskModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5"/>
              </button>
            </div>

            <form onSubmit={handleSaveTask} className="flex-1 flex flex-col gap-4 min-h-0">
              <div className="shrink-0">
                <label className="block text-xs font-medium mb-1">Título *</label>
                <input
                  type="text"
                  required
                  value={taskForm.title}
                  onChange={e => setTaskForm({ ...taskForm, title: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm outline-none focus:ring-2 ring-indigo-500"
                  placeholder="Ej: Revisar informe de planificación"
                />
              </div>

              <div className="flex-1 flex flex-col min-h-[180px]">
                <div className="flex items-center justify-between mb-1 shrink-0">
                  <label className="text-xs font-medium">Descripción *</label>
                  <span className="text-[10px] text-indigo-500 dark:text-indigo-400">
                    Soporta Markdown GFM (**negrita**, - [x] tareas, tablas, `código`)
                  </span>
                </div>
                <textarea
                  required
                  value={taskForm.description}
                  onChange={e => setTaskForm({ ...taskForm, description: e.target.value })}
                  className="flex-1 w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-mono outline-none focus:ring-2 ring-indigo-500 resize-none"
                  placeholder="Detalles, pasos siguientes o notas de contexto en formato Markdown..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Estado *</label>
                  <select
                    value={taskForm.status}
                    onChange={e => setTaskForm({ ...taskForm, status: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm outline-none"
                  >
                    {ALL_STATUSES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Contexto *</label>
                  <select
                    required
                    value={taskForm.context_id}
                    onChange={e => setTaskForm({ ...taskForm, context_id: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm outline-none"
                  >
                    {activeContexts.map(c => (
                      <option key={c.id} value={c.id}>@{c.name}</option>
                    ))}
                    {/* Keep current context in list even if archived */}
                    {editingTask && contexts.find(c => c.id === taskForm.context_id && c.active === false) && (
                      <option value={taskForm.context_id}>
                        @{contextMap[taskForm.context_id]} (archivado)
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Proyecto</label>
                  <select
                    value={taskForm.project_id}
                    onChange={e => setTaskForm({ ...taskForm, project_id: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm outline-none"
                  >
                    <option value="">Ninguno</option>
                    {activeProjects.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                    {/* Keep current project in list even if archived */}
                    {editingTask && projects.find(p => p.id === taskForm.project_id && p.active === false) && (
                      <option value={taskForm.project_id}>
                        📁 {projectMap[taskForm.project_id]} (archivado)
                      </option>
                    )}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm bg-indigo-600 hover:bg-indigo-500 text-white font-medium"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Meta Modal: Contexts & Projects Management */}
      {isMetaModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 z-50">
          <div className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-6 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Contextos y Proyectos</h3>
              <button onClick={() => setIsMetaModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5"/>
              </button>
            </div>

            {/* Contexts section */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Contextos Dinámicos
                </h4>
                <span className="text-[11px] text-slate-400">{activeContexts.length} activos</span>
              </div>

              <form onSubmit={handleAddContext} className="flex gap-2 mb-3">
                <input
                  type="text"
                  value={newContextName}
                  onChange={e => setNewContextName(e.target.value)}
                  placeholder="Nuevo contexto (ej. Hospital, Recados)..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm outline-none"
                />
                <button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium">
                  Añadir
                </button>
              </form>

              {/* Active contexts */}
              <div className="flex flex-wrap gap-1.5 mb-2">
                {activeContexts.map(c => (
                  <div
                    key={c.id}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs border border-slate-200/80 dark:border-slate-700/60"
                  >
                    <span>@{c.name}</span>
                    <button
                      onClick={() => handleToggleContextActive(c.id, false)}
                      className="text-slate-400 hover:text-rose-500 transition p-0.5"
                      title="Archivar / ocultar contexto de los desplegables"
                    >
                      <EyeOff className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Archived contexts */}
              {archivedContexts.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-[11px] font-medium text-slate-400 block mb-1.5">
                    Contextos archivados ({archivedContexts.length})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {archivedContexts.map(c => (
                      <div
                        key={c.id}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/60 dark:bg-slate-800/40 text-xs text-slate-400 border border-dashed border-slate-300 dark:border-slate-700"
                      >
                        <span className="line-through">@{c.name}</span>
                        <button
                          onClick={() => handleToggleContextActive(c.id, true)}
                          className="text-indigo-500 hover:text-indigo-600 transition p-0.5"
                          title="Reactivar contexto"
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Projects section */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Proyectos Activos
                </h4>
                <span className="text-[11px] text-slate-400">{activeProjects.length} activos</span>
              </div>

              <form onSubmit={handleAddProject} className="flex gap-2 mb-3">
                <input
                  type="text"
                  value={newProjectName}
                  onChange={e => setNewProjectName(e.target.value)}
                  placeholder="Nombre del nuevo proyecto..."
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm outline-none"
                />
                <button type="submit" className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium">
                  Añadir
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5 mb-2">
                {activeProjects.map(p => (
                  <div
                    key={p.id}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/40 text-emerald-400 text-xs border border-emerald-900/40"
                  >
                    <span>📁 {p.name}</span>
                    <button
                      onClick={() => handleToggleProjectActive(p.id, false)}
                      className="text-emerald-400/70 hover:text-rose-400 transition p-0.5"
                      title="Finalizar / Archivar proyecto"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="mt-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>{archivedProjectsCount} proyectos finalizados en total</span>
                <button
                  onClick={() => {
                    setIsMetaModalOpen(false);
                    setActiveView('archived_projects');
                  }}
                  className="text-indigo-500 hover:underline font-medium text-[11px]"
                >
                  Ver en pestaña Proyectos →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Gemini API Modal */}
      {showApiModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 z-50">
          <div className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">Configuración de Gemini AI</h3>
              <button onClick={() => setShowApiModal(false)} className="p-1 text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5"/>
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Modelo de Gemini
              </label>
              <input
                type="text"
                value={geminiModel}
                onChange={(e) => {
                  const val = e.target.value;
                  setGeminiModel(val);
                  localStorage.setItem('gemini_model', val);
                }}
                placeholder="Ej: gemini-3.8-flash"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-mono outline-none focus:ring-2 ring-indigo-500"
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-slate-400 mr-1">Sugeridos:</span>
                {['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-1.5-flash', 'gemini-1.5-pro'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setGeminiModel(m);
                      localStorage.setItem('gemini_model', m);
                    }}
                    className={`px-2 py-0.5 rounded-lg text-xs font-mono transition border ${
                      geminiModel === m
                        ? 'bg-indigo-600 border-indigo-600 text-white font-semibold'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-500'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                API Key para acceso externo (Tasker / MCP)
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Usa esta clave en el header <code className="text-indigo-400">x-api-key</code> para conectar aplicaciones externas con <code className="text-indigo-400">/api/gemini-voice</code>.
              </p>
              <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-xs break-all select-all">
                {apiKey || 'Generando clave...'}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Conector MCP remoto para gemini.google.com
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Copia esta URL y añádela en <code className="text-indigo-400">gemini.google.com</code> → Ajustes → Aplicaciones conectadas → <strong>+ Personalizado</strong>:
              </p>
              <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-xs break-all select-all">
                {apiKey ? `${window.location.origin}/api/mcp?key=${apiKey}` : 'Generando URL...'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Google Calendar Quick Selector Modal */}
      {calendarTask && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 z-50">
          <div className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base sm:text-lg flex items-center gap-2">
                {calendarLinks[calendarTask.id] ? (
                  <>
                    <CalendarCheck className="w-5 h-5 text-emerald-500" />
                    <span>Evento en Google Calendar</span>
                  </>
                ) : (
                  <>
                    <CalendarPlus className="w-5 h-5 text-sky-500" />
                    <span>Enviar a Google Calendar</span>
                  </>
                )}
              </h3>
              <button
                onClick={() => setCalendarTask(null)}
                className="p-1 text-slate-400 hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60">
              <p className="text-xs text-slate-400 mb-0.5">Tarea seleccionada</p>
              <p className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                {calendarTask.title}
              </p>
            </div>

            {calendarLinks[calendarTask.id] ? (() => {
              const savedEvent = typeof calendarLinks[calendarTask.id] === 'string'
                ? { link: calendarLinks[calendarTask.id] }
                : calendarLinks[calendarTask.id];

              let formattedDate = '';
              let formattedTime = '';
              if (savedEvent.date) {
                const parsedDate = new Date(`${savedEvent.date}T00:00:00`);
                formattedDate = parsedDate.toLocaleDateString('es-ES', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric'
                });
                if (savedEvent.allDay) {
                  formattedTime = 'Todo el día';
                } else if (savedEvent.time) {
                  const startDt = new Date(`${savedEvent.date}T${savedEvent.time}:00`);
                  const endDt = new Date(startDt.getTime() + Number(savedEvent.duration || 60) * 60000);
                  const endStr = `${String(endDt.getHours()).padStart(2, '0')}:${String(endDt.getMinutes()).padStart(2, '0')}`;
                  formattedTime = `${savedEvent.time} – ${endStr} (${savedEvent.duration || 60} min)`;
                }
              }

              return (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 space-y-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
                          Evento programado en Google Calendar:
                        </p>
                        {calendarSyncing && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Sincronizando...</span>
                          </span>
                        )}
                      </div>
                      {formattedDate && (
                        <div className="text-xs text-slate-700 dark:text-slate-200 space-y-0.5 pt-0.5">
                          <p className="font-semibold capitalize flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>{formattedDate}</span>
                          </p>
                          {formattedTime && (
                            <p className="text-slate-600 dark:text-slate-300 pl-5">
                              🕒 {formattedTime}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                    <a
                      href={savedEvent.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition shadow-xs"
                    >
                      <span>Abrir evento en Google Calendar</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>

                  {calendarFeedback && (
                    <div className="p-3 rounded-xl text-xs space-y-2 border bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300">
                      <p>{calendarFeedback.text}</p>
                      {calendarFeedback.type === 'auth' && (
                        <button
                          type="button"
                          onClick={handleAuthorizeCalendar}
                          className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition"
                        >
                          Autorizar Google Calendar
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setCalendarLinks(prev => {
                          const updated = { ...prev };
                          delete updated[calendarTask.id];
                          localStorage.setItem('gtd_calendar_links', JSON.stringify(updated));
                          return updated;
                        });
                        setCalendarFeedback(null);
                      }}
                      className="px-3 py-2 rounded-xl text-xs text-slate-500 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition"
                    >
                      Desvincular evento
                    </button>
                    <button
                      type="button"
                      onClick={() => setCalendarTask(null)}
                      className="px-4 py-2 rounded-xl text-sm bg-slate-100 dark:bg-slate-800 font-medium"
                    >
                      Cerrar
                    </button>
                  </div>
                </div>
              );
            })() : (
              <>
                {calendarFeedback && (
                  <div
                    className={`p-3 rounded-xl text-xs space-y-2 border ${
                      calendarFeedback.type === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    <p>{calendarFeedback.text}</p>
                    {calendarFeedback.link && (
                      <a
                        href={calendarFeedback.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold underline"
                      >
                        Ver evento en Google Calendar <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {calendarFeedback.type === 'auth' && (
                      <button
                        type="button"
                        onClick={handleAuthorizeCalendar}
                        className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium transition"
                      >
                        Autorizar Google Calendar
                      </button>
                    )}
                  </div>
                )}

                <form onSubmit={handleSendToGoogleCalendar} className="space-y-3.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium">Fecha del evento</label>
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={calendarForm.allDay}
                        onChange={e => setCalendarForm({ ...calendarForm, allDay: e.target.checked })}
                        className="rounded accent-indigo-600"
                      />
                      <span>Todo el día</span>
                    </label>
                  </div>

                  <input
                    type="date"
                    required
                    value={calendarForm.date}
                    onChange={e => setCalendarForm({ ...calendarForm, date: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm outline-none focus:ring-2 ring-indigo-500"
                  />

                  {!calendarForm.allDay && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">Hora de inicio</label>
                        <input
                          type="time"
                          required
                          value={calendarForm.time}
                          onChange={e => setCalendarForm({ ...calendarForm, time: e.target.value })}
                          className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm outline-none focus:ring-2 ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Duración</label>
                        <select
                          value={calendarForm.duration}
                          onChange={e => setCalendarForm({ ...calendarForm, duration: e.target.value })}
                          className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm outline-none"
                        >
                          <option value="15">15 min</option>
                          <option value="30">30 min</option>
                          <option value="60">1 hora</option>
                          <option value="90">1 h 30 min</option>
                          <option value="120">2 horas</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setCalendarTask(null)}
                      className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl text-sm bg-slate-100 dark:bg-slate-800"
                    >
                      Cerrar
                    </button>
                    <button
                      type="submit"
                      disabled={calendarSending}
                      className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-medium flex items-center justify-center gap-1.5 transition"
                    >
                      {calendarSending ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Enviando...</span>
                        </>
                      ) : (
                        <>
                          <CalendarPlus className="w-4 h-4" />
                          <span>Crear evento</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* Startup Inbox Reminder Modal */}
      {showInboxReminderModal && inboxCount > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inbox-reminder-title"
          className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 z-50"
        >
          <div className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="inbox-reminder-title" className="font-bold text-base sm:text-lg flex items-center gap-2">
                <Inbox className="w-5 h-5 text-indigo-500" />
                <span>Elementos pendientes en el Inbox</span>
              </h3>
              <button
                onClick={() => setShowInboxReminderModal(false)}
                aria-label="Cerrar aviso"
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/50 space-y-1.5">
              <p className="text-sm text-slate-700 dark:text-slate-200">
                Tienes <span className="font-bold text-indigo-600 dark:text-indigo-400">{inboxCount}</span>{' '}
                {inboxCount === 1 ? 'elemento en tu Inbox' : 'elementos en tu Inbox'} pendiente{inboxCount === 1 ? '' : 's'} de procesar.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Revísalo para organizarlos en tus listas GTD o proyectos.
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowInboxReminderModal(false)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-sm font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveView('inbox');
                  setShowInboxReminderModal(false);
                }}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Inbox className="w-4 h-4" />
                <span>Ir al Inbox</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <BackupModal
        isOpen={showBackupModal}
        onClose={() => setShowBackupModal(false)}
        session={session}
        tasks={tasks}
        contexts={contexts}
        projects={projects}
        links={links}
        linksTableMissing={linksTableMissing}
        checklists={checklists}
        checklistsTableMissing={checklistsTableMissing}
        onRestoreSuccess={fetchAllData}
      />

      <HelpModal
        isOpen={showHelpModal}
        onClose={() => setShowHelpModal(false)}
      />

      <VoiceCommandFAB apiKey={apiKey} model={geminiModel} onActionSuccess={fetchAllData}/>
    </div>
  );
}

function TaskRowCard({ task, contextName, projectName, onStatusChange, onDescriptionChange, onEdit, onDelete }) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:border-indigo-500/50 transition">
      <div className="space-y-1.5 flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <h3 className={`font-semibold text-sm ${task.status === 'Completado' ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
            {task.title}
          </h3>
          <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-xs font-medium">
            @{contextName}
          </span>
          {projectName && (
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 text-xs font-medium truncate max-w-[200px]">
              📁 {projectName}
            </span>
          )}
        </div>

        {task.description && (
          <div
            onClick={() => setIsExpanded(!isExpanded)}
            className="cursor-pointer group/desc pt-0.5"
            title="Clic para expandir / contraer descripción"
          >
            <MarkdownRenderer
              content={task.description}
              className={isExpanded ? '' : 'line-clamp-2 sm:line-clamp-3'}
              onToggleContent={onDescriptionChange ? (newDesc) => onDescriptionChange(task.id, newDesc) : undefined}
            />
            {task.description.length > 90 && (
              <span className="text-[11px] text-indigo-500 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 mt-1 font-medium">
                {isExpanded ? (
                  <>
                    <Minimize2 className="w-3 h-3" /> Mostrar menos
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3 h-3" /> Ver descripción completa
                  </>
                )}
              </span>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 pt-1">
          <span className="flex items-center gap-1">
            <Calendar className="w-3 h-3"/> Creada: {new Date(task.created_at).toLocaleDateString()}
          </span>
          {task.completed_at && (
            <span className="flex items-center gap-1 text-emerald-500">
              <CheckCircle2 className="w-3 h-3"/> Fin: {new Date(task.completed_at).toLocaleDateString()}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800 shrink-0">
        <select
          value={task.status}
          onChange={e => onStatusChange(task.id, e.target.value)}
          className="bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl text-xs font-medium outline-none"
        >
          {ALL_STATUSES.map(st => (
            <option key={st} value={st}>{st}</option>
          ))}
        </select>
        <div className="flex items-center gap-1">
          <button onClick={onEdit} className="p-2 text-slate-400 hover:text-indigo-500 rounded-lg" title="Editar tarea">
            <Edit3 className="w-4 h-4"/>
          </button>
          <button onClick={onDelete} className="p-2 text-slate-400 hover:text-rose-500 rounded-lg" title="Eliminar tarea">
            <Trash2 className="w-4 h-4"/>
          </button>
        </div>
      </div>
    </div>
  );
}
