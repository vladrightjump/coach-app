# Coach app design in Elyx

The approved Stack design, as an [Elyx](https://elyx.design/) project. Open this folder in the Elyx app.

`design/overview.elyx` is a table of who the app is for, what works in it today and what doesn't yet. Update it when the app changes.

Then see the flows in `design/flows/`. Each one shows the screens in order, with arrows and a note on how each step moves:

- `clientFirstDay.elyx`: from the coach's link to the first workout
- `clientTrainingDay.elyx`: log sets, rest, save a time, tell the coach
- `clientAround.elyx`: tabs, messages, rest day, no connection
- `coachNewClient.elyx`: invite someone and see them join
- `coachPlanWeek.elyx`: copy last week, add a part, teams, exercises
- `coachFollowUp.elyx`: from a note about pain to a changed plan
- `planOnePerson`, `sendToMany`, `mondayMorning`, `whenTheySee`, `trainFull`, `talkAboutResult`, `knowRecords`, `runProgram`, `sharedChallenge`, `writeToMany`, `libraryAndStart`, `coachOnPhone`, `aroundWeek`: the training features designed on 28 December 2026
- `newScreensDark.elyx`: ten of the new screens in the dark
- `motion.elyx`: the three main moves frame by frame, and the times to build with

A screen marked "Not built yet" is designed but not in the app.

The rest of the project:

- `design/newParts.elyx`: the parts added for the training features
- `design/colors.elyx`: every color, light and dark
- `design/textStyles.elyx`: every text style
- `design/screens/`: whole screens, one file each. `client` ones are for the phone, `coach` ones for the desktop. Change a screen here and every flow follows
- `design/blocks/`: week strip, workout cards, tab bar, coach menu, client rows
- `design/controls/`: buttons, fields, choices, switches, one day of the week
- `tokens/`: the values behind it all. Change a color here and every screen follows
- `fonts/`: Onest, under the SIL Open Font License (`fonts/OFL.txt`)

Names and numbers on the screens are made up.
