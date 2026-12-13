import React,{useEffect,useState}from"react";
import{Link,useParams}from"react-router-dom";
import{AlertTriangle,ArrowLeft,Loader2,UploadCloud}from"lucide-react";
import{useDocument}from"../lib/DocumentContext.jsx";
import LearningWorkspace from"../components/workspace/LearningWorkspace.jsx";
/* Turns raw sync/storage diagnostics into one short, readable sentence. The raw text stays available in dev builds. */
const friendlyWarning=(raw)=>{const t=String(raw||"");
 if(/also failed|could not (be )?save|couldn.t (be )?save/i.test(t))return"Some of your learning progress couldn’t be saved. Your document is still open and you can keep studying.";
 if(/sync|account|network|fetch/i.test(t))return"Your progress is saved in this browser, but we couldn’t sync it to your account right now.";
 return"Something went wrong while saving your progress. Your document is still available.";};
export default function Workspace(){const{documentId}=useParams();const{doc,loadDocumentById,status,storageWarning}=useDocument();const[loading,setLoading]=useState(true);const[openedId,setOpenedId]=useState("");const matches=doc?.documentId===documentId&&openedId===documentId;
 useEffect(()=>{let active=true;setLoading(true);setOpenedId("");loadDocumentById(documentId).then((ok)=>{if(active&&ok)setOpenedId(documentId)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[documentId,loadDocumentById]); // load and authorize the selected document ID
 if(loading&&!matches)return <section className="workspace-route-state wrap" role="status"><Loader2 className="spin"/>Loading this document…</section>;
 if(!matches)return <section className="workspace-route-state wrap" aria-live="polite"><p className="eyebrow">DOCUMENT UNAVAILABLE</p><h1>{status.error||"This document could not be opened."}</h1><p>It may have been deleted, or it may no longer be available in this account.</p><div className="actions"><Link className="btn" to="/my-learning"><ArrowLeft size={15}/>Back to My Learning</Link><Link className="btn ghost" to="/upload"><UploadCloud size={15}/>Upload notes</Link></div></section>;
 return <>{storageWarning&&<div className="ws-notice" role="status"><AlertTriangle size={17} aria-hidden="true"/><p>{friendlyWarning(storageWarning)}</p>{import.meta.env.DEV&&<details><summary>Details</summary><p>{String(storageWarning)}</p></details>}</div>}<LearningWorkspace key={doc.documentId} analysis={doc} headerExtra={<Link className="btn small ghost" to="/upload"><UploadCloud size={15}/>Add another document</Link>}/></>;
}
