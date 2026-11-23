import React,{Suspense,useEffect}from"react";
import{Outlet,useLocation}from"react-router-dom";
import{AnimatePresence,MotionConfig,motion}from"framer-motion";
import{pageVariants}from"./motion.jsx";
import PublicHeader from"./PublicHeader.jsx";
import Footer from"./Footer.jsx";
import Sparkles from"./Sparkles.jsx";
export default function Layout(){const{pathname,hash}=useLocation();useEffect(()=>{if(!hash)return;const t=setTimeout(()=>document.getElementById(hash.slice(1))?.scrollIntoView({behavior:"smooth",block:"start"}),350);return()=>clearTimeout(t)},[pathname,hash]);return <MotionConfig reducedMotion="user"><div className="app public-site"><Sparkles/><a className="skip-link" href="#main">Skip to content</a><PublicHeader/><main id="main"><AnimatePresence mode="wait" initial={false} onExitComplete={()=>window.scrollTo(0,0)}><motion.div key={pathname} variants={pageVariants} initial="initial" animate="animate" exit="exit"><Suspense fallback={<div className="route-loading" role="status">Loading SVLS…</div>}><Outlet/></Suspense></motion.div></AnimatePresence></main><Footer/></div></MotionConfig>}