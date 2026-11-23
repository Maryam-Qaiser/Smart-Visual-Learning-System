import React,{useEffect,useState}from"react";
import{Link,useParams}from"react-router-dom";
import{ArrowLeft,Loader2,UploadCloud}from"lucide-react";
import{useDocument}from"../lib/DocumentContext.jsx";
import LearningWorkspace from"../components/workspace/LearningWorkspace.jsx";
export default function Workspace(){const{documentId}=useParams();const{doc,loadDocumentById,status,storageWarning}=useDocument();const[loading,setLoading]=useState(true);const[openedId,setOpenedId]=useState("");const matches=doc?.documentId===documentId&&openedId===documentId;
 useEffect(()=>{let active=true;setLoading(true);setOpenedId("");loadDocumentById(documentId).then((ok)=>{if(active&&ok)setOpenedId(documentId)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[documentId,loadDocumentById]); // load and authorize the selected document ID
 if(loading&&!matches)return <section className="workspace-route-state wrap" role="status"><Loader2 className="spin"/>Loading this document…</section>;
 if(!matches)return <section className="workspace-route-state wrap" aria-live="polite"><p className="eyebrow">DOCUMENT UNAVAILABLE</p><h1>{status.error||"This document could not be opened."}</h1><p>It may have been deleted, or it may no longer be available in this account.</p><div className="actions"><Link className="btn" to="/my-learning"><ArrowLeft size={15}/>Back to My Learning</Link><Link className="btn ghost" to="/upload"><UploadCloud size={15}/>Upload notes</Link></div></section>;
 return <>{storageWarning&&<p className="dashboard-alert wrap" role="status">{storageWarning}</p>}<LearningWorkspace key={doc.documentId} analysis={doc} headerExtra={<Link className="btn small ghost" to="/upload"><UploadCloud size={15}/>Add another document</Link>}/></>;
}
