import { Routes, Route, Navigate } from "react-router-dom";
import { roleHome, useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import PendingApproval from "./pages/PendingApproval";
import VerifyOtp from "./pages/VerifyOtp";
import ClaimAccount from "./pages/ClaimAccount";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import ForceChangePassword from "./pages/ForceChangePassword";
import SuperAdminDashboard from "./pages/SuperAdminDashboard";
import AdminDashboard from "./pages/AdminDashboard";
import HodDashboard from "./pages/HodDashboard";
import TeacherDashboard from "./pages/TeacherDashboard";
import StudentDashboard from "./pages/StudentDashboard";
import StyleGuide from "./features/styleGuide/StyleGuide";

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <p className="center">Loading...</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return <Navigate to={roleHome(user.role)} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />

      {/* Auth v2 public & claim/recovery flows */}
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/pending-approval" element={<PendingApproval />} />
      <Route path="/verify-otp" element={<VerifyOtp />} />
      <Route path="/claim-account" element={<ClaimAccount />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      {/* Forced / voluntary password change */}
      <Route
        path="/change-password"
        element={
          <ProtectedRoute allowPasswordChange>
            <ForceChangePassword />
          </ProtectedRoute>
        }
      />

      {/* Role-based protected routes (5 canonical roles) */}
      <Route
        path="/super-admin"
        element={
          <ProtectedRoute role="super_admin">
            <SuperAdminDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/college-admin"
        element={
          <ProtectedRoute role="college_admin">
            <AdminDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/hod"
        element={
          <ProtectedRoute role="hod">
            <HodDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/teacher"
        element={
          <ProtectedRoute role="teacher">
            <TeacherDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/student"
        element={
          <ProtectedRoute role="student">
            <StudentDashboard />
          </ProtectedRoute>
        }
      />

      <Route path="/style-guide" element={<StyleGuide />} />

      {/* Unknown routes redirect to user's own home (or /login when signed out) */}
      <Route path="*" element={<Home />} />
    </Routes>
  );
}
