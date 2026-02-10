import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, type LucideIcon } from "lucide-react";
import type { User } from "../types";

type TopBarProps = {
 title: string;
 Icon: LucideIcon;
 currentUser?: User;
 onLogout: () => void;
};

export default function TopBar({
 title,
 Icon,
 currentUser,
 onLogout,
}: TopBarProps) {
 const [showUserMenu, setShowUserMenu] = useState(false);
 const userInitial = currentUser?.name?.[0]?.toUpperCase() || "U";
 const salutationLabel =
  currentUser?.salutations?.map((item) => item.shortLabel).filter(Boolean).join(" ") || "";
 const displayName = [currentUser?.rank, salutationLabel, currentUser?.name]
  .map((value) => (value ?? "").trim())
  .filter(Boolean)
  .join(" ");
 const roleLabel = currentUser?.role || "-";

 return (
  <header className="sticky top-0 z-20 border-b border-[color:var(--line)] bg-transparent backdrop-blur">
   <div className="flex items-center justify-between px-6 py-4 pt-5">
    <div className="flex items-center gap-3">
     <div className="h-10 w-10 rounded-2xl border border-[color:var(--line)] bg-white/80 text-[color:var(--ink)] flex items-center justify-center">
      <Icon size={16} />
     </div>
     <div className="text-base font-semibold text-[color:var(--ink)]">
      {title}
     </div>
    </div>
    <div className="flex items-center gap-4">
     {currentUser ? (
      <div className="relative">
       <button
        type="button"
        onClick={() => setShowUserMenu((prev) => !prev)}
        aria-expanded={showUserMenu}
        aria-haspopup="menu"
        className="flex items-center space-x-3 rounded-full px-3 py-2 border border-[color:var(--line)] bg-white/80 hover:bg-white transition-colors"
       >
        <div className="w-8 h-8 bg-[color:var(--ink)] rounded-full flex items-center justify-center text-white font-semibold shadow-sm">
         {userInitial}
        </div>
        <div className="hidden md:block text-left">
         <p className="text-sm font-medium text-[color:var(--ink)]">
          {displayName}
         </p>
         <p className="text-xs text-[color:var(--muted)]">{roleLabel}</p>
        </div>
        <ChevronDown className="w-4 h-4 text-[color:var(--muted)]" />
       </button>

       {showUserMenu && (
        <>
         <button
          type="button"
          aria-label="Close user menu"
          className="fixed inset-0 z-10"
          onClick={() => setShowUserMenu(false)}
         />
         <div className="absolute right-0 mt-2 w-48 bg-white rounded-2xl shadow-soft border border-[color:var(--line)] py-2 z-20">
          <Link
            to="/profile"
            className="block w-full px-4 py-2 text-left text-sm text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
            onClick={() => setShowUserMenu(false)}
          >
            Profile
          </Link>
          <button
            type="button"
            onClick={onLogout}
            className="w-full px-4 py-2 text-left text-sm text-[color:var(--ink)] hover:bg-[color:var(--paper)]"
          >
            Logout
          </button>
         </div>
        </>
       )}
      </div>
     ) : (
      <Link to="/login" className="primary-button">
       Login
      </Link>
     )}
    </div>
   </div>
  </header>
 );
}
