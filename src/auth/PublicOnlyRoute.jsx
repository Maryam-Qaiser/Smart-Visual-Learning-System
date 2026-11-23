import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";
import { postAuthRedirect } from "./navigation.js";

export default function PublicOnlyRoute({ children }) {
  const { authenticated, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="route-loading" role="status">Loading account…</div>;
  return authenticated
    ? <Navigate to={postAuthRedirect(location.state?.from)} replace />
    : children;
}