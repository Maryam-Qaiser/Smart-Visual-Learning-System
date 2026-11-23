import React,{lazy}from"react";
import{Routes,Route,Link,Navigate}from"react-router-dom";
import Layout from"./components/Layout.jsx";
import AppLayout from"./components/AppLayout.jsx";
import ProtectedRoute from"./auth/ProtectedRoute.jsx";
import PublicOnlyRoute from"./auth/PublicOnlyRoute.jsx";
const Home=lazy(()=>import("./pages/Home.jsx"));
const HowItWorks=lazy(()=>import("./pages/HowItWorks.jsx"));
const Demo=lazy(()=>import("./pages/Demo.jsx"));
const Login=lazy(()=>import("./pages/auth/Login.jsx"));
const Signup=lazy(()=>import("./pages/auth/Signup.jsx"));
const ForgotPassword=lazy(()=>import("./pages/auth/ForgotPassword.jsx"));
const Dashboard=lazy(()=>import("./pages/Dashboard.jsx"));
const MyLearning=lazy(()=>import("./pages/MyLearning.jsx"));
const Upload=lazy(()=>import("./pages/Upload.jsx"));
const Workspace=lazy(()=>import("./pages/Workspace.jsx"));
const Settings=lazy(()=>import("./pages/auth/UserProfile.jsx"));
function NotFound(){return <section className="not-found wrap"><p className="eyebrow">404 · PAGE NOT FOUND</p><h1>This page wandered off.</h1><p>That address does not match a page in SVLS.</p><Link className="btn" to="/">Return home</Link></section>}
export default function App(){return <Routes><Route element={<Layout/>}><Route path="/" element={<Home/>}/><Route path="/how-it-works" element={<HowItWorks/>}/><Route path="/demo" element={<Demo/>}/><Route path="/login" element={<PublicOnlyRoute><Login/></PublicOnlyRoute>}/><Route path="/signup" element={<PublicOnlyRoute><Signup/></PublicOnlyRoute>}/><Route path="/forgot-password" element={<ForgotPassword/>}/><Route path="*" element={<NotFound/>}/></Route><Route element={<ProtectedRoute><AppLayout/></ProtectedRoute>}><Route path="/dashboard" element={<Dashboard/>}/><Route path="/upload" element={<Upload/>}/><Route path="/workspace/:documentId" element={<Workspace/>}/><Route path="/workspace" element={<Navigate to="/dashboard" replace/>}/><Route path="/my-learning" element={<MyLearning/>}/><Route path="/settings" element={<Settings/>}/><Route path="/profile" element={<Navigate to="/settings" replace/>}/>{["/library","/progress"].map(path=><Route key={path} path={path} element={<Navigate to="/my-learning" replace/>}/>)}{["/concept-map","/voice","/quiz","/levels","/summary","/scenes"].map(path=><Route key={path} path={path} element={<Navigate to="/my-learning" replace/>}/>)}</Route></Routes>}
