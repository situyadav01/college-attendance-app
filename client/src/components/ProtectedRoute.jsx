import { Navigate } from "react-router-dom";
import { normalizeRole, roleHome, useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ role, roles, children, allowPasswordChange = false }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="center">Loading...</p>;
  if (!user) return <Navigate to="/login" replace />;

  // Force password change on first login before accessing any dashboard
  if (user.mustChangePassword && !allowPasswordChange) {
    return <Navigate to="/change-password" replace />;
  }

  const userRole = normalizeRole(user.role);
  const allowed = roles ? roles.map(normalizeRole) : role ? [normalizeRole(role)] : null;
  if (allowed && !allowed.includes(userRole)) {
    return <Navigate to={roleHome(userRole)} replace />;
  }

  return children;
}
