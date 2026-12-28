import React, { Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { roleHome, useAuth } from "./context/AuthContext";
import { useCollege } from "./context/CollegeContext";
import ProtectedRoute from "./components/ProtectedRoute";
import { Skeleton } from "./components/ui/primitives";

const Setup = React.lazy(() => import("./pages/Setup"));
const Login = React.lazy(() => import("./pages/Login"));
const Signup = React.lazy(() => import("./pages/Signup"));
const PendingApproval = React.lazy(() => import("./pages/PendingApproval"));
const VerifyOtp = React.lazy(() => import("./pages/VerifyOtp"));
const ClaimAccount = React.lazy(() => import("./pages/ClaimAccount"));
const ForgotPassword = React.lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = React.lazy(() => import("./pages/ResetPassword"));
const ForceChangePassword = React.lazy(() => import("./pages/ForceChangePassword"));
const AdminDashboard = React.lazy(() => import("./pages/AdminDashboard"));
const HodDashboard = React.lazy(() => import("./pages/HodDashboard"));
const TeacherDashboard = React.lazy(() => import("./pages/TeacherDashboard"));
const StudentDashboard = React.lazy(() => import("./pages/StudentDashboard"));
const StyleGuide = React.lazy(() => import("./features/styleGuide/StyleGuide"));

function PageLoader() {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-6">
      <div className="w-full max-w-sm flex flex-col gap-3">
        <Skeleton height={24} width="55%" />
        <Skeleton height={16} width="80%" />
        <Skeleton height={96} />
      </div>
    </div>
  );
}

function Home() {
  const { user, loading } = useAuth();
  const { initialized, ready } = useCollege();
  if (loading || !ready) return <PageLoader />;
  if (!initialized) return <Navigate to="/setup" replace />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return <Navigate to={roleHome(user.role)} replace />;
}

function SetupGuard({ children }) {
  const { initialized, ready } = useCollege();
  if (!ready) return <PageLoader />;
  if (initialized) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { initialized, ready } = useCollege();
  if (!ready) return <PageLoader />;

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/" element={<Home />} />

        {/* One-time first-run setup (disabled once a college exists) */}
        <Route path="/setup" element={<SetupGuard><Setup /></SetupGuard>} />

        {/* Auth v2 public & claim/recovery flows */}
        <Route path="/login" element={!initialized ? <Navigate to="/setup" replace /> : <Login />} />
        <Route path="/signup" element={!initialized ? <Navigate to="/setup" replace /> : <Signup />} />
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

        {/* Role-based protected routes (4 roles: college_admin, hod, teacher, student) */}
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

        {/* Unknown routes redirect to user's own home (or /login / /setup when signed out) */}
        <Route path="*" element={<Home />} />
      </Routes>
    </Suspense>
  );
}
