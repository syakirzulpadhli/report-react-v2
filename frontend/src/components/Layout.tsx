import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
 LayoutGrid,
 Sheet,
 FilePlus2,
 BarChart3,
 LogOut,
 User,
 Settings,
} from "lucide-react";
import { useAuthStore } from "../authStore";
import TopBar from "./TopBar";
import { useEffect, useState } from "react";
import { useReportTypesQuery } from "../data/reportQueries";
import { filterPublished, readSidebarCache, writeSidebarCache } from "../data/sidebarCache";
import type { ReportType } from "../types";

const mainLinks = [{ to: "/dashboard", label: "Dashboard", icon: LayoutGrid }];
const LOGO_SRC = "/JPT%20-%20Logo%20Jabatan-01.png";

const getRouteMeta = (pathname: string) => {
 if (pathname.startsWith("/report-types")) {
  return { title: "Modules", icon: Sheet };
 }
 if (pathname.startsWith("/reports")) {
  return { title: "Reports", icon: FilePlus2 };
 }
 if (pathname.startsWith("/dashboard")) {
  return { title: "Dashboard", icon: LayoutGrid };
 }
 if (pathname.startsWith("/profile")) {
  return { title: "Profile", icon: User };
 }
 if (pathname.startsWith("/settings")) {
  return { title: "Settings", icon: Settings };
 }
 if (pathname.startsWith("/auth") || pathname.startsWith("/login")) {
  return { title: "Sign in", icon: BarChart3 };
 }
 if (pathname.startsWith("/register")) {
  return { title: "Create account", icon: BarChart3 };
 }
 return { title: "Overview", icon: LayoutGrid };
};

export default function AppLayout() {
 const currentUser = useAuthStore((state) => state.currentUser);
 const logout = useAuthStore((state) => state.logout);
 const location = useLocation();
 const routeMeta = getRouteMeta(location.pathname);
 const RouteIcon = routeMeta.icon;
 const activeModuleId = new URLSearchParams(location.search).get("moduleId");
 const [sidebarReports, setSidebarReports] = useState<ReportType[]>(() =>
  readSidebarCache(),
 );
 const { data: reportTypes = [], isFetched } = useReportTypesQuery();

 useEffect(() => {
  if (!isFetched && reportTypes.length === 0) return;
  const published = filterPublished(reportTypes);
  setSidebarReports(published);
  writeSidebarCache(published);
 }, [reportTypes, isFetched]);

 const publishedReports = sidebarReports;

 return (
  <div className="min-h-screen">
   <div className="flex h-screen">
    <aside className="w-72 flex-shrink-0 p-4">
     <div className="flex h-full flex-col rounded-2xl border border-[color:var(--line)] bg-white shadow-soft">
      <div className="px-4 py-3 border-b border-[color:var(--line)]">
       <div className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-2xl border border-[color:var(--line)] bg-white flex items-center justify-center overflow-hidden">
         <img
          src={LOGO_SRC}
          alt="JPT logo"
          className="h-full w-full object-contain"
         />
        </div>
        <div className="text-sm font-semibold text-[color:var(--ink)] leading-tight">
         JPT Monthly Activity Report
        </div>
       </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
       <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
        Main
       </div>
       <nav className="space-y-1">
        {mainLinks.map((link) => {
         const Icon = link.icon;
         return (
          <NavLink
           key={link.to}
           to={link.to}
           className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium border transition ${
             isActive
              ? "border-[color:var(--accent)] accent-soft text-[color:var(--accent)]"
              : "border-transparent text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
            }`
           }
          >
           <Icon size={16} className="shrink-0" />
           <span className="truncate">{link.label}</span>
          </NavLink>
         );
        })}
       </nav>

       <div className="my-2 h-px bg-[color:var(--line)]/70" />

       <div>
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
         Reports
        </div>
        <div className="space-y-1">
         {publishedReports.length === 0 ? (
          <div className="px-3 py-2 text-xs text-[color:var(--muted)]">
           No published modules yet.
          </div>
         ) : (
          publishedReports.map((type) => {
           const isActive = activeModuleId === type.id;
           return (
            <Link
             key={type.id}
             to={`/reports?moduleId=${type.id}`}
             className={`group flex items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] border-l-2 border-t border-r border-b transition min-w-0 ml-3 ${
              isActive
               ? "border-[color:var(--accent)] accent-soft text-[color:var(--accent)]"
               : "border-transparent text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
             }`}
             title={type.name}
            >
             <span className="truncate">{type.name}</span>
            </Link>
           );
          })
         )}
        </div>
       </div>
      </div>

      <div className="border-t border-[color:var(--line)] px-3 py-3">
       <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[color:var(--muted)]">
        Management
       </div>
       <nav className="space-y-1">
        <NavLink
         to="/report-types"
         className={({ isActive }) =>
          `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium border transition ${
           isActive
            ? "border-[color:var(--accent)] accent-soft text-[color:var(--accent)]"
            : "border-transparent text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
          }`
         }
        >
         <Sheet size={16} className="shrink-0" />
         Modules
        </NavLink>
        <NavLink
         to="/settings"
         className={({ isActive }) =>
          `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium border transition ${
           isActive
            ? "border-[color:var(--accent)] accent-soft text-[color:var(--accent)]"
            : "border-transparent text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
          }`
         }
        >
         <Settings size={16} className="shrink-0" />
         Settings
        </NavLink>
        <button
         type="button"
         onClick={logout}
         className="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-[color:var(--ink)] hover:bg-[color:var(--paper)] transition"
        >
         <LogOut size={16} className="shrink-0" />
         Logout
        </button>
       </nav>
      </div>
     </div>
    </aside>

    <div className="flex min-h-screen flex-1 flex-col overflow-hidden">
     <TopBar
      title={routeMeta.title}
      Icon={RouteIcon}
      currentUser={currentUser}
      onLogout={logout}
     />
     <div className="flex-1 overflow-y-auto">
      <main className="w-full px-6 py-10">
       <Outlet />
      </main>
     </div>
    </div>
   </div>
  </div>
 );
}
