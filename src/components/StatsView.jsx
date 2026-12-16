import React, { useMemo, useState } from 'react';
import {
  CheckCircle2, Flame, Clock, Target, Inbox, TrendingUp,
  Folder, Tag, Bookmark, Calendar, AlertTriangle, ArrowUpRight, ArrowDownRight
} from 'lucide-react';

const ACTIVE_STATUSES = [
  { id: 'Inbox', label: 'Inbox', bar: 'bg-indigo-500', dot: 'bg-indigo-500' },
  { id: 'In Progress', label: 'In Progress', bar: 'bg-purple-500', dot: 'bg-purple-500' },
  { id: 'Next Action', label: 'Next Action', bar: 'bg-amber-500', dot: 'bg-amber-500' },
  { id: 'Action', label: 'Action', bar: 'bg-blue-500', dot: 'bg-blue-500' },
  { id: 'Waiting', label: 'Waiting', bar: 'bg-orange-500', dot: 'bg-orange-500' },
  { id: 'Someday', label: 'Someday', bar: 'bg-slate-400', dot: 'bg-slate-400' }
];

function toLocalDateKey(input) {
  if (!input) return null;
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(date, days) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  return d;
}

function formatDuration(ms) {
  if (ms == null || Number.isNaN(ms) || ms < 0) return '—';
  const totalMinutes = Math.round(ms / 60000);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const totalHours = ms / 3600000;
  if (totalHours < 24) return `${totalHours.toFixed(1)} h`;
  const totalDays = totalHours / 24;
  return `${totalDays.toFixed(1)} d`;
}

export default function StatsView({ tasks = [], contexts = [], projects = [], links = [], onNavigate }) {
  const [period, setPeriod] = useState('7d'); // '7d' | '30d' | '6m'
  const [hoveredBar, setHoveredBar] = useState(null);
  const [hoveredHeat, setHoveredHeat] = useState(null);

  const stats = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayKey = toLocalDateKey(todayStart);
    const yesterdayKey = toLocalDateKey(addDays(todayStart, -1));

    const completedTasks = tasks.filter(t => t.status === 'Completado');
    const activeTasks = tasks.filter(t => t.status !== 'Completado');

    // Maps of local date -> counts
    const completedByDay = new Map();
    const createdByDay = new Map();

    for (const t of tasks) {
      const cKey = toLocalDateKey(t.created_at);
      if (cKey) createdByDay.set(cKey, (createdByDay.get(cKey) || 0) + 1);

      if (t.status === 'Completado' && t.completed_at) {
        const fKey = toLocalDateKey(t.completed_at);
        if (fKey) completedByDay.set(fKey, (completedByDay.get(fKey) || 0) + 1);
      }
    }

    // KPI: Completed today, last 7 days, prev 7 days, current month
    const completedToday = completedByDay.get(todayKey) || 0;

    let completed7d = 0;
    let completedPrev7d = 0;
    for (let i = 0; i < 7; i++) {
      completed7d += completedByDay.get(toLocalDateKey(addDays(todayStart, -i))) || 0;
      completedPrev7d += completedByDay.get(toLocalDateKey(addDays(todayStart, -(i + 7)))) || 0;
    }

    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let completedThisMonth = 0;
    for (const [k, count] of completedByDay.entries()) {
      if (k.startsWith(monthPrefix)) completedThisMonth += count;
    }

    const weekDelta = completed7d - completedPrev7d;

    // KPI: Streaks (current & best)
    let currentStreak = 0;
    let cursor = completedByDay.has(todayKey)
      ? todayStart
      : (completedByDay.has(yesterdayKey) ? addDays(todayStart, -1) : null);

    while (cursor) {
      const k = toLocalDateKey(cursor);
      if (completedByDay.has(k)) {
        currentStreak += 1;
        cursor = addDays(cursor, -1);
      } else {
        break;
      }
    }

    const sortedDays = Array.from(completedByDay.keys()).sort();
    let bestStreak = 0;
    let run = 0;
    let prevDateObj = null;
    for (const dayStr of sortedDays) {
      const [y, m, d] = dayStr.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      if (prevDateObj && Math.round((dt - prevDateObj) / 86400000) === 1) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > bestStreak) bestStreak = run;
      prevDateObj = dt;
    }

    // KPI: Average resolution time
    let totalDurationMs = 0;
    let durationCount = 0;
    for (const t of completedTasks) {
      if (t.created_at && t.completed_at) {
        const diff = new Date(t.completed_at).getTime() - new Date(t.created_at).getTime();
        if (!Number.isNaN(diff) && diff >= 0) {
          totalDurationMs += diff;
          durationCount += 1;
        }
      }
    }
    const avgResolutionMs = durationCount > 0 ? totalDurationMs / durationCount : null;

    // KPI: Completion rate & Inbox health
    const totalTasks = tasks.length;
    const completionRate = totalTasks > 0 ? Math.round((completedTasks.length / totalTasks) * 100) : 0;
    const inboxCount = tasks.filter(t => t.status === 'Inbox').length;

    // GTD status distribution (active tasks)
    const statusDistribution = ACTIVE_STATUSES.map(st => {
      const count = activeTasks.filter(t => t.status === st.id).length;
      const pct = activeTasks.length > 0 ? Math.round((count / activeTasks.length) * 100) : 0;
      return { ...st, count, pct };
    });

    // Projects breakdown (active projects + unassigned)
    const projectStats = projects
      .filter(p => p.active !== false)
      .map(p => {
        const pTasks = tasks.filter(t => t.project_id === p.id);
        const done = pTasks.filter(t => t.status === 'Completado').length;
        const total = pTasks.length;
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        return { id: p.id, name: p.name, done, pending: total - done, total, pct };
      })
      .sort((a, b) => b.total - a.total || b.done - a.done);

    // Contexts breakdown
    const contextStats = contexts
      .filter(c => c.active !== false)
      .map(c => {
        const cTasks = tasks.filter(t => t.context_id === c.id);
        const done = cTasks.filter(t => t.status === 'Completado').length;
        const total = cTasks.length;
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        return { id: c.id, name: c.name, done, pending: total - done, total, pct };
      })
      .sort((a, b) => b.done - a.done || b.total - a.total);

    // Links stats
    const totalLinks = links.length;
    const readLinks = links.filter(l => l.read).length;
    const pendingLinks = totalLinks - readLinks;
    const readLinksPct = totalLinks > 0 ? Math.round((readLinks / totalLinks) * 100) : 0;

    return {
      todayStart,
      completedByDay,
      createdByDay,
      completedToday,
      completed7d,
      completedPrev7d,
      weekDelta,
      completedThisMonth,
      currentStreak,
      bestStreak,
      avgResolutionMs,
      totalTasks,
      completedTotal: completedTasks.length,
      activeTotal: activeTasks.length,
      completionRate,
      inboxCount,
      statusDistribution,
      projectStats,
      contextStats,
      totalLinks,
      readLinks,
      pendingLinks,
      readLinksPct
    };
  }, [tasks, contexts, projects, links]);

  // Time series for Created vs Completed chart
  const chartData = useMemo(() => {
    const { todayStart, createdByDay, completedByDay } = stats;
    const buckets = [];

    if (period === '7d') {
      for (let i = 6; i >= 0; i--) {
        const d = addDays(todayStart, -i);
        const key = toLocalDateKey(d);
        buckets.push({
          key,
          label: d.toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', ''),
          fullLabel: d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short' }),
          created: createdByDay.get(key) || 0,
          completed: completedByDay.get(key) || 0
        });
      }
    } else if (period === '30d') {
      for (let i = 29; i >= 0; i--) {
        const d = addDays(todayStart, -i);
        const key = toLocalDateKey(d);
        buckets.push({
          key,
          label: i % 5 === 0 || i === 0 ? `${d.getDate()}/${d.getMonth() + 1}` : '',
          fullLabel: d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }),
          created: createdByDay.get(key) || 0,
          completed: completedByDay.get(key) || 0
        });
      }
    } else {
      // 6m
      for (let i = 5; i >= 0; i--) {
        const d = new Date(todayStart.getFullYear(), todayStart.getMonth() - i, 1);
        const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        let created = 0;
        let completed = 0;
        for (const [k, v] of createdByDay.entries()) {
          if (k.startsWith(prefix)) created += v;
        }
        for (const [k, v] of completedByDay.entries()) {
          if (k.startsWith(prefix)) completed += v;
        }
        buckets.push({
          key: prefix,
          label: d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', ''),
          fullLabel: d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }),
          created,
          completed
        });
      }
    }

    const maxVal = Math.max(1, ...buckets.flatMap(b => [b.created, b.completed]));
    return { buckets, maxVal };
  }, [period, stats]);

  // 20-week Activity Heatmap (140 days, Monday -> Sunday)
  const heatmapWeeks = useMemo(() => {
    const { todayStart, completedByDay } = stats;
    // JS getDay(): 0=Sun, 1=Mon..6=Sat -> convert to Mon=0..Sun=6
    const todayDow = (todayStart.getDay() + 6) % 7;
    const totalWeeks = 20;
    const startDate = addDays(todayStart, -((totalWeeks - 1) * 7 + todayDow));

    const weeks = [];
    for (let w = 0; w < totalWeeks; w++) {
      const days = [];
      for (let d = 0; d < 7; d++) {
        const dt = addDays(startDate, w * 7 + d);
        const isFuture = dt > todayStart;
        const key = toLocalDateKey(dt);
        const count = isFuture ? 0 : (completedByDay.get(key) || 0);
        days.push({
          key,
          count,
          isFuture,
          label: dt.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
        });
      }
      weeks.push(days);
    }
    return weeks;
  }, [stats]);

  const getHeatColor = (count, isFuture) => {
    if (isFuture) return 'bg-transparent';
    if (count === 0) return 'bg-slate-100 dark:bg-slate-800/80';
    if (count === 1) return 'bg-emerald-200 dark:bg-emerald-900/70';
    if (count <= 3) return 'bg-emerald-400 dark:bg-emerald-700';
    if (count <= 5) return 'bg-emerald-500 dark:bg-emerald-500';
    return 'bg-emerald-600 dark:bg-emerald-400';
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-indigo-500" />
            <span>Estadísticas y Seguimiento</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Resumen de productividad, flujo GTD y tareas completadas ({stats.completedTotal} de {stats.totalTasks} tareas totales).
          </p>
        </div>

        {stats.inboxCount > 0 && onNavigate && (
          <button
            onClick={() => onNavigate('inbox')}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 transition"
          >
            <Inbox className="w-4 h-4" />
            <span>{stats.inboxCount} {stats.inboxCount === 1 ? 'pendiente' : 'pendientes'} en Inbox</span>
          </button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {/* KPI 1: Completadas */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Tareas completadas</span>
            <span className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold">{stats.completed7d}</span>
            <span className="text-xs text-slate-400">últimos 7 días</span>
          </div>
          <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">
              Hoy: <strong className="text-slate-800 dark:text-slate-200">{stats.completedToday}</strong> · Mes: <strong className="text-slate-800 dark:text-slate-200">{stats.completedThisMonth}</strong>
            </span>
            <span className={`inline-flex items-center gap-0.5 font-medium ${
              stats.weekDelta > 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : stats.weekDelta < 0
                ? 'text-rose-500'
                : 'text-slate-400'
            }`}>
              {stats.weekDelta > 0 && <ArrowUpRight className="w-3.5 h-3.5" />}
              {stats.weekDelta < 0 && <ArrowDownRight className="w-3.5 h-3.5" />}
              {stats.weekDelta > 0 ? `+${stats.weekDelta}` : stats.weekDelta} vs sem. ant.
            </span>
          </div>
        </div>

        {/* KPI 2: Racha */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Racha de productividad</span>
            <span className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-500">
              <Flame className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold">{stats.currentStreak}</span>
            <span className="text-xs text-slate-400">{stats.currentStreak === 1 ? 'día seguido' : 'días seguidos'}</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
            Mejor racha histórica: <strong className="text-slate-800 dark:text-slate-200">{stats.bestStreak}</strong> {stats.bestStreak === 1 ? 'día' : 'días'}
          </div>
        </div>

        {/* KPI 3: Tiempo medio de cierre */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Tiempo medio de cierre</span>
            <span className="p-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-500">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold">{formatDuration(stats.avgResolutionMs)}</span>
            <span className="text-xs text-slate-400">desde creación</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
            Basado en <strong className="text-slate-800 dark:text-slate-200">{stats.completedTotal}</strong> tareas finalizadas
          </div>
        </div>

        {/* KPI 4: Tasa de finalización */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Tasa de finalización</span>
            <span className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-500">
              <Target className="w-4 h-4" />
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold">{stats.completionRate}%</span>
            <span className="text-xs text-slate-400">{stats.activeTotal} activas</span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-1">
            <div
              className="h-full bg-indigo-500 rounded-full transition-all duration-500"
              style={{ width: `${stats.completionRate}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Charts Grid: Created vs Completed + GTD Flow Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Created vs Completed Bar Chart */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-sm sm:text-base">Creadas vs. Completadas</h3>
              <p className="text-xs text-slate-400">Balance de entrada y cierre de tareas</p>
            </div>
            <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl self-start">
              {[
                { id: '7d', label: '7 días' },
                { id: '30d', label: '30 días' },
                { id: '6m', label: '6 meses' }
              ].map(opt => (
                <button
                  key={opt.id}
                  onClick={() => setPeriod(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                    period === opt.id
                      ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Legend & Hover Tooltip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-xs bg-indigo-400 inline-block" />
                Creadas
              </span>
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
                Completadas
              </span>
            </div>
            {hoveredBar && (
              <div className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium">
                {hoveredBar.fullLabel}: <span className="text-indigo-500">{hoveredBar.created} creadas</span> ·{' '}
                <span className="text-emerald-500">{hoveredBar.completed} completadas</span>
              </div>
            )}
          </div>

          {/* SVG Bar Chart */}
          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 600 200" className="w-full h-48 sm:h-52 overflow-visible">
              {/* Horizontal grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                const y = 170 - ratio * 145;
                const val = Math.round(chartData.maxVal * ratio);
                return (
                  <g key={idx}>
                    <line
                      x1="28"
                      y1={y}
                      x2="595"
                      y2={y}
                      className="stroke-slate-100 dark:stroke-slate-800"
                      strokeWidth="1"
                    />
                    <text
                      x="22"
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px]"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {chartData.buckets.map((b, idx) => {
                const count = chartData.buckets.length;
                const plotWidth = 560;
                const groupW = plotWidth / count;
                const gx = 32 + idx * groupW;
                const barW = Math.min(18, Math.max(4, groupW * 0.34));
                const gap = Math.min(4, groupW * 0.08);
                const center = gx + groupW / 2;

                const hCreated = (b.created / chartData.maxVal) * 145;
                const hCompleted = (b.completed / chartData.maxVal) * 145;

                return (
                  <g
                    key={b.key}
                    onMouseEnter={() => setHoveredBar(b)}
                    onMouseLeave={() => setHoveredBar(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={gx}
                      y={15}
                      width={groupW}
                      height={160}
                      fill="transparent"
                    />
                    <rect
                      x={center - barW - gap / 2}
                      y={170 - hCreated}
                      width={barW}
                      height={Math.max(hCreated, b.created > 0 ? 3 : 0)}
                      rx="3"
                      className="fill-indigo-400 hover:fill-indigo-500 transition-all"
                    />
                    <rect
                      x={center + gap / 2}
                      y={170 - hCompleted}
                      width={barW}
                      height={Math.max(hCompleted, b.completed > 0 ? 3 : 0)}
                      rx="3"
                      className="fill-emerald-500 hover:fill-emerald-400 transition-all"
                    />
                    {b.label && (
                      <text
                        x={center}
                        y="188"
                        textAnchor="middle"
                        className="fill-slate-400 text-[10px] capitalize"
                      >
                        {b.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* GTD Flow Distribution */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm sm:text-base">Flujo GTD activo</h3>
              <p className="text-xs text-slate-400">{stats.activeTotal} tareas en curso</p>
            </div>
            {(stats.inboxCount >= 5) && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">
                <AlertTriangle className="w-3 h-3" />
                Inbox alto
              </span>
            )}
          </div>

          <div className="space-y-3">
            {stats.statusDistribution.map(st => (
              <div key={st.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-200">
                    <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                    {st.label}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    <strong className="text-slate-800 dark:text-slate-200">{st.count}</strong> ({st.pct}%)
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${st.bar} transition-all duration-500`}
                    style={{ width: `${st.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Activity Heatmap */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-sm sm:text-base flex items-center gap-2">
              <Calendar className="w-4 h-4 text-emerald-500" />
              <span>Actividad diaria (últimas 20 semanas)</span>
            </h3>
            <p className="text-xs text-slate-400">
              {hoveredHeat
                ? `${hoveredHeat.label}: ${hoveredHeat.count} ${hoveredHeat.count === 1 ? 'tarea completada' : 'tareas completadas'}`
                : 'Pasa el cursor sobre un día para ver el detalle'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span>Menos</span>
            <span className="w-3 h-3 rounded-xs bg-slate-100 dark:bg-slate-800/80 inline-block" />
            <span className="w-3 h-3 rounded-xs bg-emerald-200 dark:bg-emerald-900/70 inline-block" />
            <span className="w-3 h-3 rounded-xs bg-emerald-400 dark:bg-emerald-700 inline-block" />
            <span className="w-3 h-3 rounded-xs bg-emerald-500 inline-block" />
            <span className="w-3 h-3 rounded-xs bg-emerald-600 dark:bg-emerald-400 inline-block" />
            <span>Más</span>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1.5 min-w-full sm:min-w-0">
            <div className="grid grid-rows-7 gap-1.5 text-[10px] text-slate-400 pr-1 pt-0.5">
              <span>L</span>
              <span></span>
              <span>X</span>
              <span></span>
              <span>V</span>
              <span></span>
              <span>D</span>
            </div>
            {heatmapWeeks.map((week, wIdx) => (
              <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                {week.map(day => (
                  <div
                    key={day.key}
                    onMouseEnter={() => !day.isFuture && setHoveredHeat(day)}
                    onMouseLeave={() => setHoveredHeat(null)}
                    title={!day.isFuture ? `${day.label}: ${day.count} completadas` : undefined}
                    className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-[3px] transition-transform ${
                      !day.isFuture ? 'hover:scale-125 cursor-pointer' : ''
                    } ${getHeatColor(day.count, day.isFuture)}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Projects, Contexts & Links */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Projects Progress */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm sm:text-base flex items-center gap-2">
              <Folder className="w-4 h-4 text-indigo-500" />
              <span>Progreso por Proyecto</span>
            </h3>
            <span className="text-xs text-slate-400">{stats.projectStats.length} activos</span>
          </div>

          {stats.projectStats.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No hay proyectos activos.</p>
          ) : (
            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {stats.projectStats.map(p => (
                <div key={p.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-700 dark:text-slate-200 truncate">{p.name}</span>
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">
                      <strong className="text-emerald-600 dark:text-emerald-400">{p.done}</strong>/{p.total} ({p.pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 rounded-full transition-all duration-500"
                      style={{ width: `${p.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Contexts Ranking + Links Summary */}
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm sm:text-base flex items-center gap-2">
                <Tag className="w-4 h-4 text-emerald-500" />
                <span>Rendimiento por Contexto</span>
              </h3>
              <span className="text-xs text-slate-400">{stats.contextStats.length} contextos</span>
            </div>

            {stats.contextStats.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">No hay contextos activos.</p>
            ) : (
              <div className="space-y-3 max-h-56 overflow-y-auto pr-1">
                {stats.contextStats.map(c => (
                  <div key={c.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-slate-700 dark:text-slate-200 truncate">@{c.name}</span>
                      <span className="text-slate-500 dark:text-slate-400 shrink-0">
                        <strong className="text-emerald-600 dark:text-emerald-400">{c.done}</strong> hechas · {c.pending} pendientes
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                        style={{ width: `${c.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Links ("Ver más tarde") summary */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-500">
                <Bookmark className="w-5 h-5" />
              </span>
              <div>
                <h4 className="text-sm font-semibold">Enlaces ("Ver más tarde")</h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {stats.readLinks} leídos · {stats.pendingLinks} pendientes ({stats.readLinksPct}% completado)
                </p>
              </div>
            </div>
            {onNavigate && (
              <button
                onClick={() => onNavigate('links')}
                className="px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 transition shrink-0"
              >
                Ver enlaces
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
