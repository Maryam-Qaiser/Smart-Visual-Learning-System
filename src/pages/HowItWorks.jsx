import React from"react";
import{Link}from"react-router-dom";
import{ArrowRight,BrainCircuit,Layers,PlayCircle,UploadCloud}from"lucide-react";
import{Section}from"../components/motion.jsx";
const STEPS=[
 {icon:UploadCloud,title:"Upload lecture notes",text:"Choose a PDF, DOCX, PPTX, TXT, or Markdown file and start with the material you are studying."},
 {icon:BrainCircuit,title:"Extract and analyze",text:"SVLS reads the document in your browser and identifies concepts from its text. No external AI model is configured in this build."},
 {icon:Layers,title:"Build learning materials",text:"Review a concise summary, key concepts, a concept map, visual explanations, flashcards, and questions grounded in your document."},
 {icon:PlayCircle,title:"Learn interactively",text:"Explore a concept step by step, move through visual controls, and check your understanding with a quiz."}
];
export default function HowItWorks(){return <Section className="wrap section how-page" aria-labelledby="how-title"><div className="heading"><span className="eyebrow">YOUR LEARNING FLOW</span><h1 id="how-title">From lecture notes to understanding.</h1><p>One clear process takes your study material from upload to interactive practice.</p></div><ol className="workflow-grid four-steps">{STEPS.map(({icon:Icon,title,text},i)=><li className="workflow-step" key={title}><span className="workflow-icon"><Icon aria-hidden="true"/></span><small>STEP {i+1}</small><h2>{title}</h2><p>{text}</p></li>)}</ol><div className="how-cta"><p>Want to try the sample workspace first?</p><div className="actions"><Link className="btn ghost" to="/demo">Explore the demo <ArrowRight size={16}/></Link><Link className="btn" to="/signup">Create an account <ArrowRight size={16}/></Link></div></div></Section>}