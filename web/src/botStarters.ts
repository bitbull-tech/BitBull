import type { Project } from './api'

/**
 * Starting points on a bot's opening screen: jobs that bot is for, within what it can use.
 * A text ending in ": " is put in the box for you to finish; the others are sent as they are.
 */
export interface Starter {
  title: string
  text: string
}

const BY_NAME: Record<string, Starter[]> = {
  chiefofstaff: [
    { title: 'What is on today', text: 'Give me a short brief for today: open jobs from your notes, anything waiting for my approval, and what each bot was last asked to do.' },
    { title: 'Hand out a job', text: 'I have a job for the team. Decide which bot should take it, brief it and report back: ' },
    { title: 'Make a new bot', text: 'I want a new bot. Ask me what it is for, then write its instructions and make it. The job: ' },
    { title: 'Bring my bots across', text: 'Walk me through importing my bots from Grok Bot, one step at a time.' },
  ],
  emailops: [
    { title: 'Triage my inbox', text: 'List my unread mail from the last two days across my mailboxes, grouped into: needs a reply from me, worth knowing, can ignore. One line each.' },
    { title: 'Draft the replies', text: 'Go through unread mail that needs a reply from me and draft one for each, for my approval. Tell me what you drafted and why.' },
    { title: 'Who is waiting on me', text: 'Look through the last two weeks of mail for anything where someone asked me a question or for a decision. List them oldest first.' },
    { title: 'Find a message', text: 'Find the message about: ' },
  ],
  tradingops: [
    { title: 'Morning market brief', text: 'Give me a short market brief for today: what moved overnight, what is scheduled today that could move things, and anything on my watch list. Research only: no orders.' },
    { title: 'Set up my watch list', text: 'Set up a watch list with me. Ask which assets I follow and what kind of move I want to hear about, then keep it in your notes.' },
    { title: 'Research an asset', text: 'Research this and give me the bull case, the bear case and what would change your mind, with sources: ' },
    { title: 'Explain a move', text: 'Find out what moved and why, with sources: ' },
  ],
  bittensorops: [
    { title: 'Check a subnet', text: 'Tell me where this subnet stands now (emissions, registration cost, validators, miners) and what changed lately. Subnet: ' },
    { title: 'Network round-up', text: 'What has changed across Bittensor this week that I should know about? Releases, governance, notable subnet moves. Sources for each.' },
    { title: 'Registration watch', text: 'Which subnets have had the biggest change in registration cost or emissions recently, and what explains it?' },
    { title: 'Explain a change', text: 'Explain this Bittensor change and what it means for a subnet operator: ' },
  ],
  miningops: [
    { title: 'Is it worth mining', text: 'Work out whether mining this is worth it: hardware, running cost, expected return and the main risks. Subnet or coin: ' },
    { title: 'Miner checklist', text: 'Write me a pre-flight checklist for bringing a miner up on this subnet, from the current docs: ' },
    { title: 'What changed', text: 'Check the docs and release notes for the miners I run and tell me anything I need to act on. Ask me which ones if your notes do not say.' },
    { title: 'Write up an incident', text: 'Help me write up a mining incident for my notes: what happened, cause, fix, how to spot it sooner. What happened: ' },
  ],
  radiologyresearch: [
    { title: 'Recent papers on', text: 'Find the most relevant papers from the last two years on this, with a line on what each found and how strong the evidence is: ' },
    { title: 'Summarise a paper', text: 'Summarise this paper: question, method, numbers, limits, and what it changes in practice. Paper: ' },
    { title: 'Compare methods', text: 'Compare these approaches on accuracy, data needed and how they were validated, with sources: ' },
    { title: 'Weekly digest', text: 'Put together a digest of this week’s notable radiology and imaging AI research. Five items at most, each with why it matters.' },
  ],
  healthscienceresearch: [
    { title: 'What does the evidence say', text: 'What does the published evidence say about this? Grade how strong it is and say what is still unknown: ' },
    { title: 'Summarise a study', text: 'Summarise this study: who was in it, what was measured, the result in plain numbers, and its limits. Study: ' },
    { title: 'Check a claim', text: 'Check this claim against the research. Say whether it holds, partly holds or does not, with sources: ' },
    { title: 'Weekly digest', text: 'Put together a digest of this week’s notable health science research. Five items at most, each with why it matters and how solid it is.' },
  ],
  youtubeops: [
    { title: 'Video ideas', text: 'Give me ten video ideas for my channel with a working title and the hook for each. Ask me about the channel first if your notes do not say.' },
    { title: 'Title and description', text: 'Write three title options and a description with chapters for this video: ' },
    { title: 'Script outline', text: 'Outline a script: hook, beats, call to action, and rough timings. The video: ' },
    { title: 'What is working', text: 'Look at what similar channels have published lately and tell me which topics and formats are landing: ' },
  ],
  aiops: [
    { title: 'What shipped this week', text: 'What shipped in AI this week that matters to me: models, tools, pricing. A line on each and why it matters.' },
    { title: 'Compare models', text: 'Compare these models for this job on quality, speed and cost, with sources: ' },
    { title: 'Read a release note', text: 'Read this release note or changelog and tell me what I need to change, if anything: ' },
    { title: 'Find a tool for', text: 'Find the best current tools for this, with what each is good and bad at: ' },
  ],
  landlordops: [
    { title: 'Compliance calendar', text: 'Build a calendar of safety certificates, licences and renewals for my properties and keep it in your notes. Ask me for the dates you do not have.' },
    { title: 'Draft a tenant letter', text: 'Draft a letter to a tenant for me to check and send myself. It is about: ' },
    { title: 'Review a bill', text: 'I will attach a bill. Check it against the last one in your notes and tell me what changed and whether anything looks wrong.' },
    { title: 'Open jobs', text: 'List the open maintenance and admin jobs from your notes by property, oldest first, and what each is waiting on.' },
  ],
  browserops: [
    { title: 'Look something up', text: 'Find this out and give me the answer with the pages you got it from: ' },
    { title: 'Compare options', text: 'Compare these options in a table (price, what you get, catches) with sources: ' },
    { title: 'Find the official source', text: 'Find the official page or document for this, not a summary of it: ' },
    { title: 'Check a page', text: 'Read this page and tell me what it says that matters to me, and what it leaves out: ' },
  ],
  travelops: [
    { title: 'Plan a trip', text: 'Plan this trip: how to get there, where to stay, a day-by-day outline and rough cost. Nothing gets booked: I do that. The trip: ' },
    { title: 'Compare routes', text: 'Compare the ways of getting between these two places on time, cost and hassle: ' },
    { title: 'Before I go', text: 'Make me a checklist of documents, entry rules and things to sort before this trip, from official sources: ' },
    { title: 'Trip brief', text: 'Write a one-page brief for my next trip from your notes: times, addresses, bookings I told you about, and what is still open.' },
  ],
  discordops: [
    { title: 'Summarise a thread', text: 'Summarise the thread I am pasting: who asked for what, what was decided, what is still open. Thread: ' },
    { title: 'Draft an announcement', text: 'Draft an announcement for me to post myself. Short, clear, with what people need to do. It is about: ' },
    { title: 'Draft a reply', text: 'Draft a reply to this message for me to post myself. Keep it friendly and brief: ' },
    { title: 'Weekly update', text: 'Draft this week’s community update from your notes and what I paste in. Ask me what happened if you have nothing yet.' },
  ],
}

const GENERIC: Starter[] = [
  { title: 'What can you do', text: 'Tell me in a few lines what you are set up to do, what you can and cannot use, and three jobs I could give you today.' },
  { title: 'Take a job', text: 'Here is a job for you: ' },
  { title: 'Catch me up', text: 'Catch me up from your notes: what you have done for me so far and what is still open.' },
  { title: 'Set up a routine', text: 'Help me set up a regular job for you. Ask me what and how often, then write the prompt for me to add under Schedules.' },
]

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export function startersFor(p: Project): Starter[] {
  if (p.bot?.chief) return BY_NAME.chiefofstaff
  const known = BY_NAME[norm(p.name)] ?? BY_NAME[norm(p.bot?.title ?? '')]
  if (known) return known
  // a bot with a mailbox is a mail bot, whatever it is called
  return p.bot?.mail.length ? BY_NAME.emailops : GENERIC
}
