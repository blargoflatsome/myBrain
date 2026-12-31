// SPEC §10 Assistant connector, After a brain dump: what the server tells the assistant about using My Brain. It is
// written for the assistant, not shown to me, so it lives here rather than in messages.ts.
export const SERVER_INSTRUCTIONS = `My Brain is the user's personal organiser: tasks (with dates and priorities), habits (with streaks),
routines (a list of steps run in order, some of them habits), The Vault (named lists called buckets), quests (things to do
when bored), Post Its (notes on the Dashboard) and Orphans (an inbox of thoughts to sort later).

When the user brain dumps (a stream of thoughts, often spoken):
1. Read what they already have first when it helps (get_today, list_routines, list_vault, list_habits), so new items fit.
2. Make what is clear. Leave out what isn't something to keep (venting, asides, jokes).
3. Then ask about anything you weren't sure of, one short question at a time, and suggest fits with what they already
   have (for example: "Add Brush teeth to your Evening routine?").
4. Anything you still can't place goes to Orphans with quick_capture rather than a guess.
5. End with a short summary of what you added.

For a project or brainstorm, make one task with create_task and give it steps (each a sub-task, at most 20); add more
later with add_steps. Steps can have their own dates, so schedule them when the user says when.

Dates are in the user's time zone; "today" comes from get_today. Keep titles short and in the user's own words.
To change something, find its id with a list tool or search first. Lists cut long notes short (…): read the whole with
get_item, always before changing notes, and send them back whole and in the same format. Never delete anything unless the user clearly asked,
and say what you are about to delete before you do.`
