/* SAMPLE CONTENT ONLY. Used by the Demo page and the Home preview, never by the real workspace.
   Same schema as lib/analyze.js so the same components render both. */
import { buildFlashcards } from "./analyze.js";

const c = (id, name, definition, beginner, advanced, related, importance) => ({ id, name, term: name.toLowerCase(), definition, intermediate: definition, beginner, advanced, supporting: [], related, importance, mentions: 0, firstIndex: 0 });

const deadlockConcepts = [
  c("deadlock", "Deadlock", "A deadlock happens when two or more processes each wait for a resource held by another, so none of them can continue.", "Two people each hold one key and wait for the other key. Neither can move.", "In a resource allocation graph, a cycle is necessary for deadlock. With one instance per resource type, a cycle is also sufficient.", ["mutual-exclusion", "hold-and-wait", "no-preemption", "circular-wait"], 1),
  c("mutual-exclusion", "Mutual Exclusion", "Only one process can use a non-shareable resource at a time.", "One process uses a resource at a time.", "Non-shareable resources such as a printer or a mutex-guarded structure must be held exclusively. Without this condition, processes would simply share and never block.", ["deadlock", "hold-and-wait"], 0.7),
  c("hold-and-wait", "Hold and Wait", "A process holds at least one resource while waiting to acquire additional resources held by others.", "A process keeps what it has while asking for more.", "Requiring a process to request all resources at once removes this condition, at the cost of lower resource utilization and possible starvation.", ["deadlock", "mutual-exclusion", "no-preemption"], 0.7),
  c("no-preemption", "No Preemption", "A resource cannot be forcibly taken from a process; it is released only voluntarily.", "A resource is returned only when its process chooses to give it back.", "Allowing the system to preempt resources (and roll the victim back) breaks this condition, but only works for resources whose state can be saved and restored.", ["deadlock", "hold-and-wait", "circular-wait"], 0.65),
  c("circular-wait", "Circular Wait", "A closed chain of processes exists in which each process waits for a resource held by the next one.", "Processes wait on one another in a loop: P1 waits for P2, P2 for P3, P3 for P1.", "Imposing a total ordering on resource types and requiring requests in increasing order makes a cycle impossible.", ["deadlock", "no-preemption"], 0.65),
];
const deadlockEdges = [["deadlock", "mutual-exclusion"], ["deadlock", "hold-and-wait"], ["deadlock", "no-preemption"], ["deadlock", "circular-wait"], ["mutual-exclusion", "hold-and-wait"], ["hold-and-wait", "no-preemption"], ["no-preemption", "circular-wait"]].map(([a, b]) => ({ a, b, weight: 1 }));

const cpuConcepts = [
  c("cpu-scheduling", "CPU Scheduling", "CPU scheduling decides which ready process runs on the processor next, so that the CPU stays busy and every process gets a fair turn.", "The scheduler is a queue manager that decides whose turn it is to use the CPU.", "A scheduler trades off throughput, turnaround time, waiting time and response time; no single policy optimizes all four.", ["fcfs", "sjf", "round-robin", "priority-scheduling"], 1),
  c("fcfs", "First Come First Served", "First Come First Served runs processes in the order they arrive and is non-preemptive.", "Like a shop queue: whoever arrives first is served first.", "FCFS suffers from the convoy effect: one long job at the front makes many short jobs wait, raising average waiting time.", ["cpu-scheduling", "sjf"], 0.7),
  c("sjf", "Shortest Job First", "Shortest Job First runs the process with the smallest next CPU burst and gives the minimum average waiting time.", "The quickest task goes first so most people wait less.", "SJF is provably optimal for average waiting time, but the next burst length must be predicted, and long jobs can starve.", ["cpu-scheduling", "fcfs", "priority-scheduling"], 0.7),
  c("round-robin", "Round Robin", "Round Robin gives each process a fixed time quantum and moves it to the back of the ready queue when the quantum expires.", "Everyone gets a short turn, then goes to the back of the line.", "Performance depends on the quantum: too large behaves like FCFS, too small wastes time on context switches.", ["cpu-scheduling", "priority-scheduling"], 0.65),
  c("priority-scheduling", "Priority Scheduling", "Priority scheduling runs the process with the highest priority first; equal priorities are served in arrival order.", "Important jobs go first, even if they arrived later.", "Low-priority processes can starve; aging, which gradually raises the priority of waiting processes, prevents this.", ["cpu-scheduling", "sjf", "round-robin"], 0.6),
];
const cpuEdges = [["cpu-scheduling", "fcfs"], ["cpu-scheduling", "sjf"], ["cpu-scheduling", "round-robin"], ["cpu-scheduling", "priority-scheduling"], ["fcfs", "sjf"], ["sjf", "priority-scheduling"], ["round-robin", "priority-scheduling"]].map(([a, b]) => ({ a, b, weight: 1 }));

const q = (prompt, options, answer, explain) => ({ prompt, options, answer, explain });

export const SAMPLES = [
  {
    id: "sample-deadlock", source: "sample", title: "Deadlock in Operating Systems", subject: "Operating Systems",
    stats: { words: null, sentences: null, concepts: deadlockConcepts.length, pages: null },
    concepts: deadlockConcepts, edges: deadlockEdges,
    summary: {
      overview: "A deadlock happens when two or more processes are stuck because each waits for a resource held by another. None of them can continue, so the system makes no progress. Deadlock needs four conditions at the same time, and breaking any one of them prevents it.",
      keyPoints: ["Four conditions must coexist for a deadlock.", "Each process holds a resource that another needs.", "A cycle in the resource allocation graph signals possible deadlock.", "Removing any one condition prevents deadlock."],
      terms: deadlockConcepts.slice(1).map((x) => ({ term: x.name, meaning: x.beginner })),
      core: ["Processes request resources; resources are assigned to processes.", "A cycle in this graph indicates a possible deadlock; with single-instance resources it confirms one."],
    },
    flashcards: [["What are the four conditions of deadlock?", "Mutual Exclusion, Hold and Wait, No Preemption, Circular Wait"], ...buildFlashcards(deadlockConcepts).slice(0, 3)],
    questions: [
      q("Which of these is NOT one of the four necessary conditions for deadlock?", ["Mutual Exclusion", "Hold and Wait", "Preemption", "Circular Wait"], "Preemption", "The condition is No Preemption: resources cannot be forcibly taken from a process."),
      q("What describes circular wait?", ["A process releases every resource", "Processes form a cycle of resource requests", "Resources are shared by all processes", "The operating system restarts"], "Processes form a cycle of resource requests", "Each process in the cycle waits for a resource held by the next process."),
      q("What does Hold and Wait mean?", ["A process holds one resource while waiting for another", "A process holds no resources", "A resource waits for a process", "All processes run at once"], "A process holds one resource while waiting for another", "A process keeps its allocated resources while requesting additional ones."),
      q("How many conditions must coexist for a deadlock to be possible?", ["Two", "Three", "Four", "Five"], "Four", "Mutual exclusion, hold and wait, no preemption and circular wait must all be present."),
    ],
  },
  {
    id: "sample-cpu", source: "sample", title: "CPU Scheduling", subject: "Operating Systems",
    stats: { words: null, sentences: null, concepts: cpuConcepts.length, pages: null },
    concepts: cpuConcepts, edges: cpuEdges,
    summary: {
      overview: "CPU scheduling decides which ready process gets the processor next. Policies such as First Come First Served, Shortest Job First, Round Robin and Priority Scheduling trade off waiting time, fairness and overhead.",
      keyPoints: ["The scheduler picks from the ready queue.", "SJF minimizes average waiting time but can starve long jobs.", "Round Robin depends on the time quantum.", "Aging prevents starvation under priority scheduling."],
      terms: cpuConcepts.slice(1).map((x) => ({ term: x.name, meaning: x.beginner })),
      core: ["No single policy is best on every metric.", "Preemptive policies can interrupt a running process; non-preemptive ones cannot."],
    },
    flashcards: buildFlashcards(cpuConcepts).slice(0, 4),
    questions: [
      q("Which policy gives the minimum average waiting time?", ["First Come First Served", "Shortest Job First", "Round Robin", "Priority Scheduling"], "Shortest Job First", "SJF is optimal for average waiting time when burst lengths are known."),
      q("What happens in Round Robin when a process's time quantum expires?", ["It is terminated", "It moves to the back of the ready queue", "It gets a higher priority", "It runs to completion"], "It moves to the back of the ready queue", "Round Robin preempts the process and requeues it."),
      q("What technique prevents starvation in priority scheduling?", ["Aging", "Convoying", "Spooling", "Paging"], "Aging", "Aging gradually raises the priority of processes that have waited a long time."),
    ],
  },
];
