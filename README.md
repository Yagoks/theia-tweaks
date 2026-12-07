# Theia Tweaks

Small interface tweaks for the Theia worlds (Foundry VTT v13, dnd5e 5.x).

## Hide the "use" card of multi-beam spells
Chris's Premades casts Eldritch Blast, Scorching Ray and similar spells in parts:
- a **"use" card**, which casts the spell, spends the action and picks the beams;
- an **attack card for each beam**.

The "use" card looks like a repeated attack, so this module hides it from the chat. The card still exists, because Chris's
Premades needs it; it is just not shown.

Settings:
- **Hide the "use" card of multi-beam spells:** on by default.
- **Multi-beam spells:** the Chris's Premades identifiers of the spells to treat this way. Default:
  `eldritchBlast, scorchingRay`. Case and dashes are ignored, so the Chris's Premades 2 identifiers (`eldritch-blast`) match
  too.

Other Chris's Premades spells (Hex, Spirit Guardians…) keep their main card.

## Don't animate Midi's dice twice
Midi-QOL shows the 3D dice of attacks and damage itself. Dice So Nice then animated the same dice again when the item card
received the rolls, so a Starry Wisp showed its d20 and its damage twice. This skips that second throw on Midi's item
cards; the rolls don't change. Setting: **Don't animate Midi's dice twice** (on by default).

## "Can't benefit from Invisible"
An active effect flagged `flags.theia-tweaks.noInvisible` (Starry Wisp) keeps its creature from being invisible:
- **When it lands:** the Invisible condition is removed.
- **While it lasts:** Invisible can't be applied, and a notice says why.

## Anchor Chris's Premades self templates

Chris's Premades places some cones and lines with range Self itself (Breath of the Dragon, for example), so Midi-QOL's **Constrain Template Placement** doesn't anchor them. This tweak gives those previews Midi's anchor, so the template stays on the caster's token border and the mouse only turns it.

If the player cancels the template (right click), the use stops before the damage is rolled: no dice and no card in the chat.

- **Anchor Chris's Premades self templates to the caster:** on by default. Needs Midi-QOL.

## Clear others' effects from dead creatures

When an NPC drops to 0 hit points or gets the Dead condition, the temporary effects other creatures put on it are removed, along with their animations (for example Ray of Frost's Reduced Movement). Its own effects and conditions such as Dead, Unconscious and Prone stay. Player characters at 0 hit points keep everything, since they aren't dead.

- **Clear others' effects from dead creatures:** on by default.

## Offer each reaction once per attack

Without a reaction condition, Midi-QOL offered reactions such as Shield and Feather Fall at every step of an attack: before the roll, when attacked, when hit and before the damage. They are now offered only when the attack hits, with the roll already on screen, and never twice for the same attack. Reactions with their own condition still follow it.

Reactions that Gambit's Premades asks for itself, such as Counterspell (reaction condition `false`), are never offered by Midi-QOL. Counterspell is offered only when a spell is cast.

- **Offer each reaction once per attack:** on by default.

## Missing animations

Some modules ask Sequencer for animations from packs this world doesn't have. Theia Tweaks swaps them for an animation that exists, so they play instead of failing:

- Gambit's Premades Counterspell: the beam `animated-spell-effects-cartoon.energy.beam.01` becomes `jb2a.energy_strands.complete.dark_purple02.01` on the creature whose spell is countered.
- Its success message said "you cast undefined"; it now names the spell.
- Gambit's Premades' Identify window lays out each item on one row (image, name and button), a little wider.

## Somatic spell failure (Slow)

An effect can set `flags.theia-tweaks.somaticFailure` to a percentage (Slow's "Slowed" effect sets 25). When that creature casts a spell with a Somatic component, a d100 is rolled after the casting (the slot and the action are already spent) and before any attack or saving throw: at or under the number the spell fails. Above it, the spell goes on normally. Needs Midi-QOL.

## Remove duplicate concentration

Midi-QOL and the system sometimes create two "Concentrating" effects for a single casting. The active GM keeps the first one, moves the effects tied to the second (on the targets) onto it, and removes the second.

- **Remove duplicate concentration:** on by default.

## HP alerts

Give an actor the flag `flags.theia-tweaks.hpAlert` (a number, or `{ value, message }`) and the GM is warned — a notification, a GM-only chat message and a sound — when its hit points drop to that value or below. It fires once each time the HP crosses the line.

Used on the Perpetual Mechanical Array at 105 HP (Defensive Array).

## Damage macros

An effect with the change `flags.theia-tweaks.onDamageMacro` (the name of a world macro) runs that macro right before the damage against the creature is applied, on the client running the attack. The macro gets `{ theiaPass: "onDamage", token, actor, ditem, workflow, effect }` as `args[0]` and may change `ditem`. Used by `Theia_Deflect_Attacks` (the monk's Deflect Attacks, which also counts temporary hit points correctly).

## Initiative macros

An item with the flag `flags.theia-tweaks.onInitiativeMacro` (the name of a world macro) runs that macro, on the active GM's client, when its owner's initiative is rolled (sheet, combat tracker or Epic Rolls). The macro gets `{ theiaPass: "onInitiative", actor, item, combatants }` as `args[0]`. Used by `Theia_Uncanny_Metabolism` (the monk is asked whether to use Uncanny Metabolism: heal and regain all Focus Points).

Damage and initiative macros written by a GM also run for players who may not execute script macros.

## Summon macros

An item with the flag `flags.theia-tweaks.onSummonMacro` (the name of a world macro) runs that macro right after one of its activities summons creatures, on the client that summoned them. The macro gets `{ theiaPass: "onSummon", actor, item, activity, profile, tokens, options }` as `args[0]`. Used by `Theia_Greater_Familiar` (the Familiarist's Greater Familiar: Growing Form and Arcane Amalgamation).

## Move-away macros

An item with the flag `flags.theia-tweaks.onMoveAwayMacro` (the name of a world macro) runs that macro, on the active GM's client, when another token ends a move farther from its owner's token than it started, while a combat is running and within the item's range. The macro gets `{ theiaPass: "onMoveAway", actor, item, token, mover, before, after }` as `args[0]` (`before` and `after` are the distances). Used by `Theia_Vyke`: when a creature marked by his Brand moves away, the GM is asked whether Vyke uses the reaction "Not Again.".

## Nearby-hit macros

An item with the flag `flags.theia-tweaks.onNearbyHitMacro` (the name of a world macro) runs that macro after Midi-QOL checks the hits of an attack roll, once for each creature hit within the item's range of its owner's token (the owner included; 30 feet when the item has no range), on the client running the attack. The macro gets `{ theiaPass: "onNearbyHit", actor, item, token, target, attacker, workflow }` as `args[0]` and may change `workflow.targets` / `workflow.hitTargets` before the damage. Used by Sven's Cloud Rune (`Theia_Rune_Knight`): the reaction sends the attack to another creature, with the same roll against its AC.

## Dismiss summons at 0 HP

When a token whose actor has the flag `flags.theia-tweaks.dismissAtZero` drops to 0 Hit Points, the active GM is asked whether to remove it, as Chris's Premades does for its summons. Used by the Familiarist's Greater Familiar.

## Initiative reroll

An effect that sets `flags.theia-tweaks.initiativeReroll` to a number (Hypervigilance sets 9) rerolls the initiative d20 once when it shows that number or lower; the new roll stays.

## Scheduled lights

An ambient light with the flag `flags.theia-tweaks.schedule` = `{ on: 19, off: 23 }` is lit only between those hours of the world clock (as SmallTime shows it) and hidden the rest of the day. The active GM updates the lights of the viewed and the active scene whenever the time changes.

## Gift scenes (Stylish Relationship Tracker)

An NPC can hold the flag `flags.theia-tweaks.giftScenes` = `{ "<item name, lower case>": { title, recollection, quote, image } }`. When one of those items is given as a Gift, the active GM fills the gift event the tracker logs with that scene, so the Event Log shows it as a scene recall. With no image, it uses the relationship portrait.

## Hit points on level up

Theia's rule: take the average, or roll; one reroll is allowed and the second result stays. In the level-up window, after the first roll the average can no longer be taken, and after the second roll the roll button is locked. Players can't type a hit point value by hand; the GM still can.

## Chris's Premades 1 macros on Chris's Premades 2

The Theia macros call Chris's Premades 1 helpers (`chrisPremades.utils.genericUtils.update`, `effectUtils.createEffect`, `socketUtils.firstOwner`, `Teleport.target` and others). Chris's Premades 2 moved them into Coven's Automation Toolkit (`globalThis.cat`), several under other names. When only Chris's Premades 2 is installed, `chrisPremades` is rebuilt on top of the toolkit the first time a macro reads it, so the same macros run on both versions. With Chris's Premades 1 nothing changes.

## Spell areas as regions (Foundry 14)

Foundry 14 and dnd5e 6 place spell areas as regions instead of measured templates. Those regions get the old template fields, read-only (`t`, `x`, `y`, `distance`, `direction`, `width`, `angle`, in feet and degrees), and their creation also fires `createMeasuredTemplate`, so macros written for templates (Cold Snap, Winds of Healing, Star Dust, Water Cannon…) keep working. On Foundry 13 nothing changes.

A spell area is recognized by either flag: core's `core.MeasuredTemplate`, or `dnd5e.dimensions`, which is the only one dnd5e 6.0.6 keeps on the region it creates.

While an area is being placed, Ctrl + mouse wheel turns it 5° at a time and Shift + mouse wheel 15°. Mass Edit replaces the region layer's mouse wheel handler (to turn the hovered region), which also blocked turning an area being placed; during a placement this module uses Foundry's own handler again. Needs libWrapper.

Mass Edit also replaces region dragging, so dragging a placed area's shape handles (a cone's length or angle, a line's width) moved the whole area, and only the GM could drag. Dragging a handle edits the shape again, as in Foundry, and the area's owner can drag it.

## Grapples last until released (Foundry 14)

A grapple lasts until the grappler lets go, the target escapes, or the grappler is incapacitated or drops to 0 HP. Coven's Automation Toolkit also ends a grapple whenever either creature finishes a move out of reach, and its drag can leave the target behind or on the grappler's square. So a grapple effect removed right after either creature moved (without teleporting) is kept; after the grappler moves, a target left out of reach or on its square goes to the square next to it, on the side it came from; and moving a grappled creature out of its grappler's reach is refused. To let go, use a utility activity with identifier `release-grapple` (Punch and Grab's "Release Grapple"), which deletes the grapple with `{ theiaRelease: true }`.

## Effect durations with Seasons & Stars (Foundry 14)

Foundry 14 ends effects with a time-based duration (1 minute, 1 hour…) when the world time passes it, outside or inside combat (each round advances the clock 6 seconds). It measures the remaining time with the world calendar, and Seasons & Stars' calendar does date arithmetic there: "0 days and 6 seconds" became minus one day, so those effects never expired (Giant's Might, Hex…) and their remaining time showed as a date. While an effect's duration is measured, this module uses Foundry's own calendar arithmetic and formatting; Seasons & Stars keeps its calendar everywhere else. Needs libWrapper (falls back to a direct patch).

## Features tab: sections, order and collapse

The dnd5e character sheet groups features by class, species, background and Other Features. Two sections are added, in both grouping modes (by origin and by active/passive), and stay hidden when empty:

- **Item Features**: features that come from an item, such as a socketed gem.
- **Actions**: the standard actions every character has (Attack, Dash, Dodge, Help, Hide, Ready, Search…), recognized by identifier when no class, species or background grants them.

Any item can be put in one of them with the flag `flags.theia-tweaks.section` = `"items"` (or `"gems"`) or `"actions"`, or kept where dnd5e puts it with `"none"`. Needs libWrapper.

Default order: Class Features, Species Features, Background Features, Other Features, Item Features, Actions. Drag a section's title onto another section to reorder them, and click the caret before a title to collapse or expand it. Both are saved per user, apply to every character sheet and hold when the sheet is reopened: the order is applied to the sheet's section data before it renders.

The same caret collapses the sections of the **Inventory** tab (by item type) and the **Spells** tab (by casting method and spell level), also saved per user.

## Socketed gems: tooltip and options

SC Simple Sockets shows a socketed gem as a small icon under its item on the actor sheet. Hovering the icon shows the gem's image, name and description; clicking it offers **Show in Chat** (a card with the gem's description) and, when the gem gave the item activities, **Use** for each. A gem Simple Sockets conceals (unidentified, with *Conceal unidentified gems* on) shows only its name to players.

## Scene lights switch

A GM button in the Token and Lighting controls turns every light of the viewed scene off, or back on. Lights are switched off by hiding them, so neither the scene's darkness nor the world clock lights them again until the button is pressed again. Lights that were already hidden stay hidden.

## Frenzied Madness on the token HUD

The Theia_Frenzied_Madness macro keeps one "Frenzied Madness (n/5)" effect per creature. Its stacks 1 to 4 are token statuses, each with its own numbered icon (`Atlantis/icons/frenzied-madness-1.webp` to `-4.webp`), so the token shows how close the madness is to bursting. The GM can set the stacks from the token HUD: picking a level replaces the creature's current madness effect with that level. The status always follows the stack count, however the effect was created.

## Recasting Find Familiar

Chris's Premades refuses to cast Find Familiar while the caster already has a familiar, and it only says so in CAT's log. The spell also stays blocked if the familiar's token was deleted by hand. Casting it again now asks to confirm. On Yes, the old familiar is dismissed through CAT and the spell goes on as usual, so a new familiar (or a new form) can be picked. On No, nothing changes.

## Monk strikes in the Optional Bonus dialog

Empowered Strikes (Force) and Draconic Strike (acid, cold, fire, lightning or poison) only change an Unarmed Strike's damage type. Chris's Premades asks for each in its own dialog, one after the other. With the items pointing at the `theiaMonkStrike` macro (`flags.cat.macros.roll`), both are entries of the Optional Bonus damage dialog instead: Empowered Strikes shows a Force tag, Draconic Strike a damage type picker, only one of the two can be ticked (the dialog is then titled "Damage Change"), and the picked type replaces the roll's type.

### On Hit: Stunning Strike and Punch and Grab

Both happen at the same time after a hit, so the player picks which to use and in which order. With Chris's Premades' Stunning Strike prompt removed from the feature's activity (`flags.cat.macros.roll = []`), once the attack's workflow is complete an "On Hit" dialog offers Stunning Strike (any weapon or unarmed hit that qualifies, Focus Point and use left) and Punch and Grab (feature identifier `punch-and-grab`: once per turn, on your turn, an Unarmed Strike that hit one Medium or smaller creature not grappled yet). Drag the features to use into the "Use, in this order" box (top runs first; clicking a card also moves it); whatever stays in "Available" is not used, and an empty box uses none. When only one applies, it asks just that one. Stunning Strike rolls the feature's save and, on a success, applies its other effects as Chris's Premades does; Punch and Grab uses the Unarmed Strike's Grapple activity for free.

## Monk movement trail

Chris's Premades makes Step of the Wind and Patient Defense pick the whole path at once. With its `movementAnimation` macro removed from those activities, using one gives the monk a marker effect that ends with the turn, and every move made while it lasts plays the dash trail. The monk moves normally and can stop anywhere, and Wings Unfurled is offered when Step of the Wind is used, before moving.

## Install
Manifest URL: `https://github.com/Yagoks/theia-tweaks/releases/latest/download/module.json`
