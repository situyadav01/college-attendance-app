import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import ChangePassword from "./ChangePassword";
import { ThemeToggle } from "./ui/primitives";

export default function Layout({ title, tabs, tab, setTab, children }) {
  const { user, logout } = useAuth();
  const [showPw, setShowPw] = useState(false);
  return (
    <div>
      <header className="navbar">
        <div>
          <b>{title}</b>
          <span className="muted"> | {user.name}</span>
        </div>
        <div className="row" style={{ margin: 0 }}>
          <ThemeToggle />
          <button className="btn-outline" onClick={() => setShowPw(true)}>Change password</button>
          <button className="btn-outline" onClick={logout}>Logout</button>
        </div>
      </header>
      {tabs && (
        <nav className="tabs">
          {tabs.map((t) => (
            <button key={t} className={t === tab ? "tab active" : "tab"} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </nav>
      )}
      <main className="container">{children}</main>
      {showPw && <ChangePassword onClose={() => setShowPw(false)} />}
    </div>
  );
}
