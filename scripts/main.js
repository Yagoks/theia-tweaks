// Theia Tweaks — small interface tweaks.

const MODULE_ID = "theia-tweaks";

Hooks.once("init", () => {
  // dnd5e 6 warns on every roll-data read of the old bonuses.<type>.attack keys, and Plutonium reads them all
  // the time, flooding the console. Silence only that warning.
  CONFIG.compatibility?.excludePatterns?.push(/bonuses\.\w+\.attack has moved/);

  game.settings.register(MODULE_ID, "hideBeamUseCard", {
    name: "Hide the \"use\" card of multi-beam spells",
    hint: "Chris's Premades casts Eldritch Blast, Scorching Ray and similar spells with a \"use\" card and then one attack card per beam. Hide the \"use\" card so the chat shows only the beams. The card still exists (Chris's Premades needs it); it is just not shown.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => ui.chat?.render?.()
  });
  game.settings.register(MODULE_ID, "noDoubleDice", {
    name: "Don't animate Midi's dice twice",
    hint: "Midi-QOL shows the 3D dice of attacks and damage itself; Dice So Nice then animated the same dice again when the card received the rolls. Skip that second animation on Midi's item cards. The rolls don't change.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  game.settings.register(MODULE_ID, "beamSpells", {
    name: "Multi-beam spells",
    hint: "Chris's Premades identifiers of the spells whose \"use\" card is hidden, comma-separated.",
    scope: "world",
    config: true,
    type: String,
    default: "eldritchBlast, scorchingRay",
    onChange: () => ui.chat?.render?.()
  });
  game.settings.register(MODULE_ID, "clearEffectsOnDeath", {
    name: "Clear others' effects from dead creatures",
    hint: "When an NPC drops to 0 hit points or gets the Dead condition, remove the temporary effects other creatures put on it (Ray of Frost's Reduced Movement, for example), along with their animations. Conditions such as Dead, Unconscious and Prone stay.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  game.settings.register(MODULE_ID, "reactionOnce", {
    name: "Offer each reaction once per attack",
    hint: "Midi-QOL offered reactions without a reaction condition (Shield, Feather Fall…) at every step of an attack: before the roll, when attacked, when hit and before the damage. Offer them only when the attack hits, and never twice for the same attack.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  game.settings.register(MODULE_ID, "dedupeConcentration", {
    name: "Remove duplicate concentration",
    hint: "Midi-QOL and the system sometimes create two \"Concentrating\" effects for one casting. Keep the first, move the effects tied to the second onto it, and remove the second.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
  game.settings.register(MODULE_ID, "anchorSelfTemplates", {
    name: "Anchor Chris's Premades self templates to the caster",
    hint: "Chris's Premades places some cones and lines itself (Breath of the Dragon, for example), so Midi-QOL's \"Constrain Template Placement\" doesn't anchor them. While placing a cone or line with range Self, keep it on the edge of the caster's token, the same way Midi-QOL does; the mouse only turns it. Needs Midi-QOL.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
});

/* -------------------------------------------- */
/*  Chris's Premades 1 helpers on CPR 2         */
/* -------------------------------------------- */

/**
 * The Theia macros call Chris's Premades 1 helpers (chrisPremades.utils…). Chris's Premades 2 moved them into Coven's
 * Automation Toolkit (globalThis.cat), several under other names. Where only CPR 2 is installed, rebuild the old names
 * on top of the toolkit, so the same macros run on both. Nothing happens where CPR 1 is installed.
 */
function buildCprShim() {
  const cat = globalThis.cat?.utils;
  if (!cat) return undefined;
  const { documentUtils, effectUtils, actorUtils, tokenUtils, queryUtils } = cat;
  const tokenDoc = t => t?.document ?? t;
  return {
    utils: {
      ...cat,
      genericUtils: {
        ...cat.genericUtils,
        update: documentUtils.update,
        remove: document => documentUtils.deleteDocument(document),
        setFlag: documentUtils.setFlag,
        createEmbeddedDocuments: documentUtils.createEmbeddedDocuments,
        updateEmbeddedDocuments: documentUtils.updateEmbeddedDocuments,
        deleteEmbeddedDocuments: documentUtils.deleteEmbeddedDocuments
      },
      effectUtils: {
        ...effectUtils,
        getEffectByIdentifier: documentUtils.getEffectByIdentifier,
        applyConditions: actorUtils.applyConditions,
        // CPR 1 created one effect and kept the identifier in its own flags; the toolkit reads flags.cat.identifier.
        createEffect: async (document, effectData, { identifier, ...options } = {}) => {
          const data = foundry.utils.deepClone(effectData);
          if (identifier) foundry.utils.setProperty(data, "flags.cat.identifier", identifier);
          return (await effectUtils.createEffects(document, [data], options))?.[0];
        }
      },
      tokenUtils: {
        ...tokenUtils,
        grappleHelper: (source, target, item, { noContest = false, flatDC } = {}) => tokenUtils.grapple(tokenDoc(source), tokenDoc(target),
          { activity: item?.system?.activities?.contents?.[0], flatDC, contest: !noContest }),
        isGrappledBy: (target, source) => tokenUtils.getGrappled(tokenDoc(source)).some(t => t.id === tokenDoc(target)?.id)
      },
      socketUtils: { ...queryUtils }
    },
    Teleport: {
      target: async (tokens, _origin, { range, animation } = {}) => {
        for (const token of tokens) await tokenUtils.teleportToken(tokenDoc(token), { range, animation: animation === "none" ? undefined : animation });
      }
    }
  };
}

// The toolkit sets globalThis.cat late in its own ready, so build the old names the first time a macro reads them.
Hooks.once("init", () => {
  const cpr = game.modules.get("chris-premades");
  if (!cpr?.active || foundry.utils.isNewerVersion("2.0.0", cpr.version) || "chrisPremades" in globalThis) return;
  let shim;
  Object.defineProperty(globalThis, "chrisPremades", {
    configurable: true,
    get() { return (shim ??= buildCprShim()); },
    set(value) { Object.defineProperty(globalThis, "chrisPremades", { value, writable: true, configurable: true }); }
  });
});

/* -------------------------------------------- */
/*  Spell areas as regions (Foundry 14)         */
/* -------------------------------------------- */

/**
 * Foundry 14 and dnd5e 6 place spell areas as regions instead of measured templates.
 * The Theia macros read template fields (t, x, y, distance and width in feet, direction in degrees) and some wait for
 * the createMeasuredTemplate hook. Give those regions the same read-only fields, and fire that hook when one is created.
 */
// Core flags a placed area as core.MeasuredTemplate; dnd5e 6.0.6 only flags the preview, and the region it creates
// carries flags.dnd5e.dimensions instead.
const isTemplateRegion = region => !!(region.flags?.core?.MeasuredTemplate || region.flags?.dnd5e?.dimensions);

function templateFields(region) {
  const shape = region.shapes?.[0];
  const scene = region.parent;
  if (!shape || !scene) return null;
  const px = scene.grid.size / scene.grid.distance;
  switch (shape.type) {
    case "circle":
    case "ring":
      return { t: "circle", x: shape.x, y: shape.y, distance: shape.radius / px, direction: 0, width: 0 };
    case "cone":
      return { t: "cone", x: shape.x, y: shape.y, distance: shape.radius / px, direction: shape.rotation, angle: shape.angle, width: 0 };
    case "line":
      return { t: "ray", x: shape.x, y: shape.y, distance: shape.length / px, direction: shape.rotation, width: shape.width / px };
    case "rectangle":
      // A template square ran from its corner along the diagonal.
      return { t: "rect", x: shape.x, y: shape.y, distance: Math.hypot(shape.width, shape.height) / px,
        direction: shape.rotation + Math.toDegrees(Math.atan2(shape.height, shape.width)), width: 0 };
    case "emanation": {
      const base = shape.base ?? {};
      return { t: "circle", x: base.x + (base.width ?? 1) * scene.grid.size / 2, y: base.y + (base.height ?? 1) * scene.grid.size / 2,
        distance: shape.radius / px, direction: 0, width: 0 };
    }
  }
  return null;
}

let regionTemplates = false;

Hooks.once("init", () => {
  const Region = CONFIG.Region?.documentClass;
  // Foundry 13 still has measured templates, and its regions are never flagged as one.
  if (!Region || game.release.generation < 14) return;
  for (const key of ["t", "x", "y", "distance", "direction", "width", "angle"]) {
    if (key in Region.prototype) continue;
    Object.defineProperty(Region.prototype, key, {
      configurable: true,
      get() { return isTemplateRegion(this) ? templateFields(this)?.[key] : undefined; }
    });
  }
  regionTemplates = true;
});

Hooks.on("createRegion", (region, options, userId) => {
  if (regionTemplates && isTemplateRegion(region)) Hooks.callAll("createMeasuredTemplate", region, options, userId);
});

// Mass Edit overrides RegionLayer#_onMouseWheel to rotate the hovered region, which also swallows Ctrl/Shift + wheel
// while a spell area is being placed, so the area can't be turned. Keep Foundry's own handler during a placement.
// Foundry's handler is taken here, at load, before any libWrapper override replaces it.
const coreRegionWheel = foundry.canvas?.layers?.RegionLayer?.prototype._onMouseWheel;
// Mass Edit also overrides Region#_onDragLeftMove and Region#_canDrag: dragging a shape handle (a cone's length or
// angle, a line's width) moved the whole region instead, and only the GM could drag. Keep Foundry's handle editing,
// and let the region's owner drag it as Foundry allows.
const RegionObject = foundry.canvas?.placeables?.Region;
const coreRegionCanDrag = RegionObject?.prototype._canDrag;
Hooks.once("setup", () => {
  if (!coreRegionWheel || game.release.generation < 14 || !globalThis.libWrapper) return;
  libWrapper.register(MODULE_ID, "foundry.canvas.layers.RegionLayer.prototype._onMouseWheel", function (wrapped, event) {
    return this._placementContext ? coreRegionWheel.call(this, event) : wrapped(event);
  }, "MIXED");
  libWrapper.register(MODULE_ID, "foundry.canvas.placeables.Region.prototype._onDragLeftMove", function (wrapped, event) {
    const handle = event.interactionData?.handle;
    return handle ? handle.controls._onDragMove(event) : wrapped(event);
  }, "MIXED");
  if (coreRegionCanDrag) libWrapper.register(MODULE_ID, "foundry.canvas.placeables.Region.prototype._canDrag", function (wrapped, user, event) {
    return coreRegionCanDrag.call(this, user, event) || wrapped(user, event);
  }, "MIXED");
  // These wrappers sit on purpose around Mass Edit's overrides: don't warn about the conflict.
  libWrapper.ignore_conflicts(MODULE_ID, "multi-token-edit", [
    "foundry.canvas.layers.RegionLayer.prototype._onMouseWheel",
    "foundry.canvas.placeables.Region.prototype._onDragLeftMove",
    "foundry.canvas.placeables.Region.prototype._canDrag"
  ]);
});

/* -------------------------------------------- */
/*  Dragging grappled creatures                 */
/* -------------------------------------------- */

/**
 * Grapples last until the grappler lets go (or the target escapes, or the grappler is incapacitated or drops to 0 HP).
 * Coven's Automation Toolkit also ends a grapple whenever either creature finishes a move out of reach, and its own
 * drag leaves the target on the grappler's starting square when the grappler moves more than one square in one go.
 * - A grapple effect removed right after either creature moved (without teleporting) is kept.
 * - After the grappler moves, a target left out of reach or on the grappler's own square is put on the square next to it,
 *   on the side the grappler came from.
 * - Moving a grappled creature out of its grappler's reach is refused (release the grapple first).
 * - Releasing: delete the grapple effect with { theiaRelease: true } (Punch and Grab's "Release Grapple" activity).
 */
const GRAPPLE_IDS = ["grappleSource", "grappleTarget"];
const recentMoves = new Map(); // token id -> time of the last non-teleport move

function grapplePartners(tokenDoc) {
  const scene = tokenDoc?.parent;
  if (!scene) return [];
  const out = [];
  for (const e of tokenDoc.actor?.effects ?? []) {
    const id = e.flags?.cat?.identifier;
    if (!GRAPPLE_IDS.includes(id)) continue;
    const other = scene.tokens.get(e.flags.cat.grapple?.tokenId);
    if (other) out.push({ effect: e, other, role: id === "grappleSource" ? "grappler" : "grappled", reach: e.flags.cat.grapple?.reach ?? 5 });
  }
  return out;
}

function withinGrappleReach(a, b, reach, posA) {
  const size = a.parent.grid.size;
  const ax = posA?.x ?? a.x, ay = posA?.y ?? a.y;
  // Gap in grid squares between the two footprints (0 = adjacent or overlapping).
  const gapX = Math.max(0, Math.max(b.x - (ax + (a.width * size)), ax - (b.x + (b.width * size)))) / size;
  const gapY = Math.max(0, Math.max(b.y - (ay + (a.height * size)), ay - (b.y + (b.height * size)))) / size;
  return Math.max(gapX, gapY) * a.parent.grid.distance <= reach - (a.parent.grid.distance);
}

Hooks.on("preUpdateToken", (tokenDoc, changes, options) => {
  if (!("x" in changes) && !("y" in changes)) return;
  if (options.teleport || options.theiaGrappleDrag) return;
  recentMoves.set(tokenDoc.id, Date.now());
  for (const { other, role, reach } of grapplePartners(tokenDoc)) {
    if (role !== "grappled") continue;
    const pos = { x: changes.x ?? tokenDoc.x, y: changes.y ?? tokenDoc.y };
    if (withinGrappleReach(tokenDoc, other, reach, pos)) continue;
    ui.notifications.warn(`${tokenDoc.name} is grappled by ${other.name}. Release the grapple first.`);
    return false;
  }
});

Hooks.on("preDeleteActiveEffect", (effect, options) => {
  if (!GRAPPLE_IDS.includes(effect.flags?.cat?.identifier) || options.theiaRelease) return;
  const actor = effect.parent;
  if (!(actor instanceof Actor)) return;
  const mine = actor.getActiveTokens(false, true)[0];
  const other = mine?.parent?.tokens.get(effect.flags.cat.grapple?.tokenId);
  if (!mine || !other) return;
  const grappler = effect.flags.cat.identifier === "grappleSource" ? actor : other.actor;
  if ((grappler?.system.attributes?.hp?.value ?? 1) <= 0 || grappler?.statuses?.has("incapacitated")) return;
  const now = Date.now();
  const moved = [mine.id, other.id].some(id => (now - (recentMoves.get(id) ?? 0)) < 4000);
  if (moved) return false;
});

Hooks.on("moveToken", (tokenDoc, movement) => {
  if (game.release.generation < 14 || !game.users.activeGM?.isSelf) return;
  if (CONFIG.Token.movement.actions[movement.destination?.action]?.teleport) return;
  const dest = movement.destination, origin = movement.origin;
  if (!dest || !origin || ((dest.x === origin.x) && (dest.y === origin.y))) return;
  const targets = grapplePartners(tokenDoc).filter(p => p.role === "grappler");
  if (!targets.length) return;
  setTimeout(async () => {
    const size = tokenDoc.parent.grid.size;
    const sx = Math.sign(origin.x - dest.x), sy = Math.sign(origin.y - dest.y);
    for (const { other, reach } of targets) {
      const target = tokenDoc.parent.tokens.get(other.id);
      if (!target) continue;
      const overlaps = (target.x < tokenDoc.x + (tokenDoc.width * size)) && (tokenDoc.x < target.x + (target.width * size))
        && (target.y < tokenDoc.y + (tokenDoc.height * size)) && (tokenDoc.y < target.y + (target.height * size));
      if (!overlaps && withinGrappleReach(target, tokenDoc, reach)) continue;
      const stepX = (sx || ((sy) ? 0 : -1)), stepY = sy;
      const x = dest.x + (stepX < 0 ? -target.width * size : stepX > 0 ? tokenDoc.width * size : 0);
      const y = dest.y + (stepY < 0 ? -target.height * size : stepY > 0 ? tokenDoc.height * size : 0);
      await target.update({ x, y }, { theiaGrappleDrag: true });
    }
  }, 1000);
});

// Punch and Grab's "Release Grapple" activity (identifier "release-grapple") lets go of everything this creature grapples.
Hooks.on("midi-qol.RollComplete", async workflow => {
  if (workflow?.activity?.identifier !== "release-grapple") return;
  const actor = workflow.actor;
  const own = actor.effects.filter(e => e.flags?.cat?.identifier === "grappleSource");
  if (!own.length) return ui.notifications.info(`${actor.name} isn't grappling anyone.`);
  for (const e of own) await e.delete({ theiaRelease: true });
});

/**
 * Coven's Automation Toolkit gives its two grapple effects ("Grappling X" on the grappler, "Grappled by Y" on the
 * target) the image of the item used to grapple, usually the unarmed-strike fist, which other effects also use.
 * Both effects get dnd5e's Grappled condition icon instead, so a grapple always reads as one at a glance.
 */
const GRAPPLE_ICON = "systems/dnd5e/icons/svg/statuses/grappled.svg";
Hooks.on("preCreateActiveEffect", effect => {
  const identifier = effect.flags?.cat?.identifier;
  if ((identifier === "grappleSource") || (identifier === "grappleTarget")) effect.updateSource({ img: GRAPPLE_ICON });
});

/* -------------------------------------------- */
/*  Effect durations with Seasons & Stars       */
/* -------------------------------------------- */

/**
 * Foundry 14 measures time-based effect durations with the world calendar (componentsToTime, componentsToUnit,
 * difference, timeToComponents, format). Seasons & Stars replaces those methods with date arithmetic, where day 0
 * means "the day before day 1": a 6-second remainder came out as -86394 seconds, so time-based effects (Giant's
 * Might, Hex…) never expired, and their remaining time was labelled as a date. While an effect's time-based duration
 * is prepared, the core calendar arithmetic and formatting are used instead; the calendar keeps its own methods
 * everywhere else. Combat advances the world time 6 seconds per round, so these effects also run out in combat.
 */
const CORE_DURATION_METHODS = ["componentsToTime", "componentsToUnit", "difference", "timeToComponents", "format"];

function withCoreCalendarArithmetic(fn) {
  const calendar = game.time?.calendar;
  const core = foundry.data?.CalendarData?.prototype;
  if (!calendar || !core || (calendar.constructor === foundry.data.CalendarData)) return fn();
  const own = CORE_DURATION_METHODS.filter(m => Object.hasOwn(calendar, m)).map(m => [m, calendar[m]]);
  for (const m of CORE_DURATION_METHODS) calendar[m] = core[m];
  try { return fn(); }
  finally {
    for (const m of CORE_DURATION_METHODS) delete calendar[m];
    for (const [m, value] of own) calendar[m] = value;
  }
}

Hooks.once("init", () => {
  if ((game.release.generation < 14) || !game.modules.get("seasons-and-stars")?.active) return;
  const target = "foundry.documents.ActiveEffect.prototype._prepareTimeBasedDuration";
  const wrapper = function(wrapped, ...args) { return withCoreCalendarArithmetic(() => wrapped(...args)); };
  if (game.modules.get("lib-wrapper")?.active) libWrapper.register(MODULE_ID, target, wrapper, "WRAPPER");
  else {
    const proto = foundry.documents.ActiveEffect.prototype;
    const original = proto._prepareTimeBasedDuration;
    proto._prepareTimeBasedDuration = function(...args) { return wrapper.call(this, original.bind(this), ...args); };
  }
});

/* -------------------------------------------- */
/*  Features tab: sections, order and collapse  */
/* -------------------------------------------- */

/**
 * The dnd5e character sheet groups features by class, species, background and "Other Features". Two more sections
 * are added, in both grouping modes (by origin and by active/passive):
 * - Item Features: features that come from an item, such as a socketed gem (Matron's Grave-Sign);
 * - Actions: the standard actions every character gets (Dash, Dodge, Help…), recognized by identifier when they
 *   aren't granted by a class, species or background.
 * Any item can be moved to one of them with the flag `flags.theia-tweaks.section` = "items" (or "gems") or
 * "actions", or kept where dnd5e puts it with "none".
 *
 * Section order: Class Features, Species, Background, Other, Item Features, Actions by default. Each user can drag a
 * section's title onto another section to reorder them (flags.theia-tweaks.featureSectionOrder) and click the caret
 * to collapse or expand a section (flags.theia-tweaks.featureSectionCollapsed). The order is applied to the sheet's
 * section data before it renders, so it holds every time the sheet opens.
 */
const THEIA_FEATURE_SECTIONS = {
  items: { label: "Item Features" },
  actions: { label: "Actions" }
};
const SECTION_ALIASES = { gems: "items" };
const STANDARD_ACTIONS = new Set([
  "attack", "check-cover", "dash", "disengage", "dodge", "fall", "grapple", "help", "hide", "improvise", "influence",
  "jump", "knock-out", "long-jump", "magic", "mount", "ready", "search", "shove", "squeeze", "stabilize", "study",
  "suffocation", "underwater", "utilize"
]);
const SECTION_ORDER_FLAG = "featureSectionOrder";
const SECTION_COLLAPSE_FLAG = "featureSectionCollapsed";
const SECTION_DRAG_TYPE = "text/theia-section";

function theiaFeatureSection(item) {
  let flag = item.getFlag?.(MODULE_ID, "section");
  if (flag === "none") return null;
  flag = SECTION_ALIASES[flag] ?? flag;
  if (flag in THEIA_FEATURE_SECTIONS) return flag;
  if ((item.type === "feat") && !item.system.advancementRootItem && STANDARD_ACTIONS.has(item.system.identifier)) {
    return "actions";
  }
  return null;
}

/** Default rank of a section id: classes first (as dnd5e orders them), then species, background, other, ours. */
function defaultSectionRank(section, index) {
  const fixed = { active: 0, passive: 1, species: 1000, background: 2000, other: 3000, "theia-items": 4000,
    "theia-actions": 5000 };
  return fixed[section.id] ?? (100 + index);
}

function sortFeatureSections(sections) {
  const saved = (game.user.getFlag(MODULE_ID, SECTION_ORDER_FLAG) ?? []).map(k => (k === "theia-gems" ? "theia-items" : k));
  // Default order first; then the sections the user placed take the slots they hold, in the saved order.
  const byDefault = sections.map((section, index) => ({ section, rank: defaultSectionRank(section, index) }))
    .sort((a, b) => a.rank - b.rank).map(r => r.section);
  const placed = byDefault.filter(s => saved.includes(s.id)).sort((a, b) => saved.indexOf(a.id) - saved.indexOf(b.id));
  let next = 0;
  const result = byDefault.map(s => (saved.includes(s.id) ? placed[next++] : s));
  result.forEach((s, i) => (s.order = (i + 1) * 10));
  return result;
}

Hooks.once("init", () => {
  if (!game.modules.get("lib-wrapper")?.active || (game.system.id !== "dnd5e")) return;
  const sheet = "dnd5e.applications.actor.CharacterActorSheet.prototype";
  libWrapper.register(MODULE_ID, `${sheet}._prepareItemFeature`, async function(wrapped, item, ctx, ...args) {
    const result = await wrapped(item, ctx, ...args);
    const section = theiaFeatureSection(item);
    if (section && ctx?.groups) ctx.groups.origin = ctx.groups.activation = `theia-${section}`;
    return result;
  }, "WRAPPER");
  libWrapper.register(MODULE_ID, `${sheet}._prepareFeaturesContext`, async function(wrapped, context, options, ...args) {
    const result = await wrapped(context, options, ...args);
    const Inventory = customElements.get(this.options.elements.inventory);
    if (!Inventory || !Array.isArray(context.sections)) return result;
    const columns = context.sections[0]?.columns
      ?? Inventory.mapColumns([{ id: "uses", order: 200 }, "recovery", "controls"]);
    const extra = Object.entries(THEIA_FEATURE_SECTIONS).map(([id, { label }]) => ({
      columns, id: `theia-${id}`, label, order: 0, groups: { origin: `theia-${id}`, activation: `theia-${id}` }
    }));
    context.sections = sortFeatureSections([...context.sections, ...Inventory.prepareSections(extra)]);
    return result;
  }, "WRAPPER");
});

function featureSectionKey(section) {
  return section.dataset.groupOrigin ?? section.dataset.groupActivation ?? null;
}

function featureSections(root) {
  const tab = root.querySelector('.tab[data-tab="features"]');
  return tab ? [...tab.querySelectorAll(".items-section")].filter(s => featureSectionKey(s)) : [];
}

/** Reorders the rendered sections too, in case the sheet re-sorted them after the data was prepared. */
function applyFeatureSectionOrder(root) {
  const sections = featureSections(root);
  const parent = sections[0]?.parentElement;
  if (!parent) return;
  const order = sortFeatureSections(sections.map(s => ({ id: featureSectionKey(s), el: s })));
  for (const { el } of order) parent.append(el);
}

function applyFeatureSectionCollapse(root) {
  const collapsed = game.user.getFlag(MODULE_ID, SECTION_COLLAPSE_FLAG) ?? {};
  for (const section of featureSections(root)) {
    const key = featureSectionKey(section);
    const list = section.querySelector(".item-list");
    const isCollapsed = !!collapsed[key];
    section.classList.toggle("theia-collapsed", isCollapsed);
    if (list) list.style.display = isCollapsed ? "none" : "";
    const caret = section.querySelector(".items-header .theia-section-caret");
    if (caret) caret.className = `theia-section-caret fa-solid ${isCollapsed ? "fa-caret-right" : "fa-caret-down"}`;
  }
}

function enableFeatureSectionControls(root) {
  for (const section of featureSections(root)) {
    const title = section.querySelector(".items-header .item-name");
    if (!title || title.dataset.theiaDrag) continue;
    title.dataset.theiaDrag = "true";
    title.draggable = true;
    title.style.cursor = "grab";
    title.dataset.tooltipText = "Drag to reorder sections";

    // Collapse caret
    const caret = document.createElement("i");
    caret.className = "theia-section-caret fa-solid fa-caret-down";
    caret.style.cssText = "cursor:pointer;margin-right:6px;width:10px";
    caret.dataset.tooltipText = "Collapse or expand";
    caret.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      const key = featureSectionKey(section);
      const collapsed = foundry.utils.deepClone(game.user.getFlag(MODULE_ID, SECTION_COLLAPSE_FLAG) ?? {});
      if (collapsed[key]) delete collapsed[key];
      else collapsed[key] = true;
      await game.user.unsetFlag(MODULE_ID, SECTION_COLLAPSE_FLAG);
      await game.user.setFlag(MODULE_ID, SECTION_COLLAPSE_FLAG, collapsed);
      applyFeatureSectionCollapse(root);
    });
    title.prepend(caret);

    // Drag to reorder
    title.addEventListener("dragstart", event => {
      event.stopPropagation();
      event.dataTransfer.setData(SECTION_DRAG_TYPE, featureSectionKey(section));
      event.dataTransfer.effectAllowed = "move";
    });
    section.addEventListener("dragover", event => {
      if (!event.dataTransfer.types.includes(SECTION_DRAG_TYPE)) return;
      event.preventDefault();
      event.stopPropagation();
    });
    section.addEventListener("drop", async event => {
      const key = event.dataTransfer.getData(SECTION_DRAG_TYPE);
      if (!key) return;
      event.preventDefault();
      event.stopPropagation();
      const keys = featureSections(root).map(featureSectionKey);
      const target = featureSectionKey(section);
      if (key === target) return;
      keys.splice(keys.indexOf(key), 1);
      const { top, height } = section.getBoundingClientRect();
      const after = event.clientY > top + (height / 2);
      keys.splice(keys.indexOf(target) + (after ? 1 : 0), 0, key);
      const saved = (game.user.getFlag(MODULE_ID, SECTION_ORDER_FLAG) ?? []).filter(k => !keys.includes(k));
      await game.user.setFlag(MODULE_ID, SECTION_ORDER_FLAG, [...keys, ...saved]);
      applyFeatureSectionOrder(root);
    });
  }
}

Hooks.on("renderCharacterActorSheet", (app, element) => {
  const root = element instanceof HTMLElement ? element : app.element;
  if (!root) return;
  const refresh = () => {
    applyFeatureSectionOrder(root);
    enableFeatureSectionControls(root);
    applyFeatureSectionCollapse(root);
  };
  refresh();
  requestAnimationFrame(refresh);
});

/**
 * The same caret collapses the sections of the Inventory tab (by item type) and the Spells tab (by casting method
 * and spell level), saved per user in the same flag (keys "inventory:<type>" and "spells:<method>:<level>").
 */
const COLLAPSIBLE_TABS = {
  inventory: s => {
    const type = s.dataset.groupType ?? s.dataset.groupContents;
    return type ? `inventory:${type}` : null;
  },
  spells: s => ((s.dataset.method !== undefined) ? `spells:${s.dataset.method}:${s.dataset.level ?? ""}` : null)
};

function collapsibleSections(root, tab) {
  const element = root.querySelector(`.tab[data-tab="${tab}"]`);
  const keyOf = COLLAPSIBLE_TABS[tab];
  return element ? [...element.querySelectorAll(".items-section")].map(s => [s, keyOf(s)]).filter(([, k]) => k) : [];
}

function applyTabCollapse(root, tab) {
  const collapsed = game.user.getFlag(MODULE_ID, SECTION_COLLAPSE_FLAG) ?? {};
  for (const [section, key] of collapsibleSections(root, tab)) {
    const isCollapsed = !!collapsed[key];
    section.classList.toggle("theia-collapsed", isCollapsed);
    const list = section.querySelector(".item-list");
    if (list) list.style.display = isCollapsed ? "none" : "";
    const caret = section.querySelector(".items-header .theia-section-caret");
    if (caret) caret.className = `theia-section-caret fa-solid ${isCollapsed ? "fa-caret-right" : "fa-caret-down"}`;
  }
}

function enableTabCollapse(root, tab) {
  for (const [section, key] of collapsibleSections(root, tab)) {
    const title = section.querySelector(".items-header .item-name");
    if (!title || title.querySelector(".theia-section-caret")) continue;
    const caret = document.createElement("i");
    caret.className = "theia-section-caret fa-solid fa-caret-down";
    caret.style.cssText = "cursor:pointer;margin-right:6px;width:10px";
    caret.dataset.tooltipText = "Collapse or expand";
    caret.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      const collapsed = foundry.utils.deepClone(game.user.getFlag(MODULE_ID, SECTION_COLLAPSE_FLAG) ?? {});
      if (collapsed[key]) delete collapsed[key];
      else collapsed[key] = true;
      await game.user.unsetFlag(MODULE_ID, SECTION_COLLAPSE_FLAG);
      await game.user.setFlag(MODULE_ID, SECTION_COLLAPSE_FLAG, collapsed);
      applyTabCollapse(root, tab);
    });
    title.prepend(caret);
  }
}

Hooks.on("renderCharacterActorSheet", (app, element) => {
  const root = element instanceof HTMLElement ? element : app.element;
  if (!root) return;
  const refresh = () => {
    for (const tab of Object.keys(COLLAPSIBLE_TABS)) {
      enableTabCollapse(root, tab);
      applyTabCollapse(root, tab);
    }
  };
  refresh();
  requestAnimationFrame(refresh);
});

/* -------------------------------------------- */
/*  Socketed gems: tooltip and options          */
/* -------------------------------------------- */

/**
 * SC Simple Sockets shows a socketed gem as a small icon under its host item on the actor sheet, with no way to read
 * what the gem does. Hovering it shows the gem's image, name and description (from the snapshot Simple Sockets keeps
 * on the host item); clicking it offers Show in Chat and, when the gem gave the item activities, Use. A gem that
 * Simple Sockets conceals (unidentified, with "Conceal unidentified gems" on) shows only its name to players.
 */
const SOCKETS_ID = "sc-simple-sockets";

function gemSlotsOf(item) {
  return (item?.getFlag?.(SOCKETS_ID, "sockets") ?? []).map((slot, index) => ({ slot, index })).filter(s => s.slot?.gem);
}

function gemSnapshotData(slot) {
  const data = slot?._gemData?.data;
  if (typeof data !== "string") return data ?? null;
  try { return JSON.parse(data); } catch { return null; }
}

function gemIsConcealed(slot) {
  if (game.user.isGM) return false;
  let conceal = true;
  try { conceal = game.settings.get(SOCKETS_ID, "concealUnidentifiedGems"); } catch {}
  return conceal && (gemSnapshotData(slot)?.system?.identified === false);
}

function gemForBadge(badge, actor) {
  const container = badge.closest(".sc-sockets-badges[data-item-id]");
  const item = actor?.items?.get(container?.dataset.itemId);
  if (!item) return null;
  const name = badge.querySelector("img")?.alt;
  const filled = [...container.querySelectorAll(".gem:not(.empty)")];
  const position = filled.filter(b => b.querySelector("img")?.alt === name).indexOf(badge);
  const match = gemSlotsOf(item).filter(({ slot }) => (slot.gem.name === name) || (slot._gemData?.name === name))[position];
  return match ? { item, ...match } : null;
}

function gemTooltipHtml({ slot }, description) {
  const name = foundry.utils.escapeHTML(slot.gem?.name ?? slot._gemData?.name ?? "");
  const img = slot.gem?.img ?? slot._gemData?.img ?? "";
  const body = gemIsConcealed(slot) ? "" : `<div class="theia-gem-tooltip-body">${description}</div>`;
  return `<section class="theia-gem-tooltip" style="max-width:360px">`
    + `<header style="display:flex;align-items:center;gap:6px;margin-bottom:4px">`
    + `<img src="${img}" width="32" height="32" style="border:none"><strong>${name}</strong></header>`
    + `${body}<footer style="opacity:.7;font-size:.85em;margin-top:4px">Click for options</footer></section>`;
}

async function gemDescription({ item, slot }) {
  const raw = (slot._gemData?.description ?? "") + (slot._gemData?.socketDescription ?? "");
  return foundry.applications.ux.TextEditor.implementation.enrichHTML(raw, { relativeTo: item, secrets: false });
}

function gemActivities({ item, index }) {
  return (item.system.activities?.contents ?? [...(item.system.activities ?? [])])
    .filter(a => a.flags?.[SOCKETS_ID]?.sourceGem?.slot === index);
}

async function gemShowInChat(gem) {
  const name = gem.slot.gem?.name ?? gem.slot._gemData?.name;
  const img = gem.slot.gem?.img ?? gem.slot._gemData?.img;
  const content = gemIsConcealed(gem.slot) ? "" : await gemDescription(gem);
  await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor: gem.item.actor }),
    content: `<div class="dnd5e2 chat-card item-card"><section class="card-header description">`
      + `<header class="summary"><img class="gold-icon" src="${img}"><div class="name-stacked">`
      + `<span class="title">${foundry.utils.escapeHTML(name)}</span><span class="subtitle">${foundry.utils.escapeHTML(gem.item.name)}</span>`
      + `</div></header><section class="details card-content">${content}</section></section></div>`
  });
}

async function gemOptions(gem) {
  const activities = gemIsConcealed(gem.slot) ? [] : gemActivities(gem);
  const buttons = [{ action: "chat", label: "Show in Chat", icon: "fa-solid fa-comment", default: true }];
  for (const activity of activities) buttons.push({ action: activity.id, label: `Use: ${activity.name}`, icon: "fa-solid fa-gem" });
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: gem.slot.gem?.name ?? "Gem", icon: "fa-solid fa-gem" },
    content: `<p>${foundry.utils.escapeHTML(gem.item.name)}</p>`, buttons, rejectClose: false
  });
  if (choice === "chat") return gemShowInChat(gem);
  const activity = activities.find(a => a.id === choice);
  if (activity) return activity.use();
}

Hooks.on("renderActorSheetV2", (app, element) => {
  const root = element instanceof HTMLElement ? element : app.element;
  if (!root || root.dataset.theiaGems || !game.modules.get(SOCKETS_ID)?.active) return;
  root.dataset.theiaGems = "true";
  root.addEventListener("pointerover", event => {
    const badge = event.target.closest?.(".sc-sockets-badges .gem:not(.empty)");
    if (!badge || badge.dataset.tooltipHtml) return;
    const gem = gemForBadge(badge, app.document);
    if (!gem) return;
    badge.dataset.tooltipDirection = "LEFT";
    badge.dataset.tooltipHtml = gemTooltipHtml(gem, foundry.utils.cleanHTML(gem.slot._gemData?.description ?? ""));
    gemDescription(gem).then(html => {
      badge.dataset.tooltipHtml = gemTooltipHtml(gem, html);
      if (game.tooltip.element === badge) game.tooltip.activate(badge);
    });
  }, true);
  root.addEventListener("click", event => {
    const badge = event.target.closest?.(".sc-sockets-badges .gem:not(.empty)");
    if (!badge) return;
    const gem = gemForBadge(badge, app.document);
    if (!gem) return;
    event.preventDefault();
    event.stopPropagation();
    game.tooltip.deactivate();
    gemOptions(gem);
  }, true);
});

/* -------------------------------------------- */
/*  Multi-beam spells                           */
/* -------------------------------------------- */

const normalizeId = id => String(id ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The usage card of a listed Chris's Premades multi-beam spell (Eldritch Blast, Scorching Ray…): the casting
 * ("use") activity, which has no roll. CPR 1 listed the beam activities in flags.chris-premades.spellActivities;
 * CPR 2 rolls them from the multiSingleTarget macro configured on the item (flags.cat).
 */
function isBeamUseCard(message) {
  // dnd5e 6 keeps the activity and item on message.system; 5.x kept them in flags.dnd5e.
  const ref = message.system?.activity ?? message.flags?.dnd5e?.activity;
  if (!ref?.uuid && !ref?.id) return false;
  const activity = ref.uuid ? fromUuidSync(ref.uuid, { strict: false }) : null;
  const itemUuid = message.system?.item?.uuid ?? message.flags?.dnd5e?.item?.uuid;
  const item = activity?.item ?? (itemUuid ? fromUuidSync(itemUuid, { strict: false }) : null);
  const listed = String(game.settings.get(MODULE_ID, "beamSpells")).split(",").map(normalizeId).filter(Boolean);
  const automation = globalThis.cat?.utils?.automationUtils;
  if (item?.flags?.cat && automation) {
    if (!listed.includes(normalizeId(item.system.identifier))) return false;
    const useId = automation.getGenericConfigValue(item, "chris-premades", "multiSingleTarget", "activityId");
    return !!useId && (activity?.id ?? ref.id) === useId && !(message.rolls?.length);
  }
  const cpr = item?.flags?.["chris-premades"];
  if (!listed.includes(normalizeId(cpr?.info?.identifier))) return false;
  if (activity && activity.type !== "utility") return false;
  const beams = cpr?.spellActivities;
  if (!Array.isArray(beams) || !beams.length) return false;
  const beamIds = new Set(beams.map(key => cpr.activityIdentifiers?.[key] ?? key));
  const id = activity?.id ?? ref.id;
  return !beamIds.has(id) && !(message.rolls?.length);
}

Hooks.on("renderChatMessageHTML", (message, html) => {
  if (!game.settings.get(MODULE_ID, "hideBeamUseCard")) return;
  if (isBeamUseCard(message)) html.style.display = "none";
});

// Dice So Nice re-animates the rolls of Midi's item card, after Midi already showed them: skip that second throw.
Hooks.on("diceSoNiceMessageProcessed", (messageId, interception) => {
  if (!game.settings.get(MODULE_ID, "noDoubleDice")) return;
  if (!game.settings.get("midi-qol", "ConfigSettings")?.showDSN) return;
  const message = game.messages.get(messageId);
  const usage = message?.type === "usage" || message?.flags?.dnd5e?.messageType === "usage";
  if (!message?.flags?.["midi-qol"] || !usage) return;
  interception.willTrigger3DRoll = false;
});

/* -------------------------------------------- */
/*  "Can't benefit from Invisible"              */
/* -------------------------------------------- */

// An effect flagged flags.theia-tweaks.noInvisible (e.g. Starry Wisp) keeps its creature from being invisible:
// the condition is removed when the effect lands, and can't be applied while the effect lasts.
const isInvisibleEffect = data => [...(data?.statuses ?? [])].includes("invisible");
const blocksInvisible = actor => actor?.effects?.some(e => e.flags?.[MODULE_ID]?.noInvisible && !e.disabled);

Hooks.on("preCreateActiveEffect", (effect, data) => {
  const actor = effect.parent;
  if (!(actor instanceof Actor) || !isInvisibleEffect(data) || !blocksInvisible(actor)) return;
  ui.notifications.info(`${actor.name} não pode ficar invisível (${actor.effects.find(e => e.flags?.[MODULE_ID]?.noInvisible)?.name}).`);
  return false;
});

Hooks.on("createActiveEffect", async effect => {
  if (!effect.flags?.[MODULE_ID]?.noInvisible || !game.users.activeGM?.isSelf) return;
  const actor = effect.parent;
  if (!(actor instanceof Actor)) return;
  const invisible = actor.effects.filter(e => e.statuses.has("invisible")).map(e => e.id);
  if (invisible.length) await actor.deleteEmbeddedDocuments("ActiveEffect", invisible);
});

/**
 * Chris's Premades places some self cones and lines with its own dnd5e template preview (Breath of the Dragon…), which
 * Midi-QOL's "Constrain Template Placement" doesn't anchor. Give those previews Midi's anchor flags, so the template stays
 * on the caster's token border and the mouse only turns it.
 */
function anchorData(document) {
  if (!["cone", "ray"].includes(document.t)) return null;
  if (document.flags?.["midi-qol"]?.anchorToToken) return null;
  const origin = document.flags?.dnd5e?.origin ?? document.flags?.["midi-qol"]?.originUuid;
  const item = origin ? fromUuidSync(origin, { strict: false }) : null;
  if (!(item?.flags?.["chris-premades"] || item?.flags?.cat) || !item.actor) return null;
  const self = (item.system.range?.units === "self") || item.system.activities?.some(a => a.range?.units === "self");
  if (!self) return null;
  const tokens = item.actor.getActiveTokens(true).filter(t => t.document.parent === canvas.scene);
  const token = tokens.find(t => t.controlled) ?? tokens[0];
  return token ? { anchorToToken: true, sourceTokenUuid: token.document.uuid } : null;
}

/** When the player cancels one of those previews (right click), the use stops before Midi rolls the damage. */
const cancelledPreviews = new Map();
const itemKey = item => (item ? `${item.actor?.uuid}.${item.id}` : null);

Hooks.once("ready", () => {
  const AbilityTemplate = game.dnd5e?.canvas?.AbilityTemplate;
  if (!AbilityTemplate || !game.modules.get("midi-qol")?.active) return;
  const drawPreview = AbilityTemplate.prototype.drawPreview;
  AbilityTemplate.prototype.drawPreview = function(...args) {
    if (!game.settings.get(MODULE_ID, "anchorSelfTemplates")) return drawPreview.apply(this, args);
    const data = anchorData(this.document);
    if (data) this.document.updateSource({ flags: { "midi-qol": data } });
    const result = drawPreview.apply(this, args);
    if (data) {
      const key = itemKey(fromUuidSync(this.document.flags.dnd5e?.origin ?? this.document.flags["midi-qol"].originUuid, { strict: false }));
      const cancel = () => cancelledPreviews.set(key, Date.now());
      Promise.resolve(result).then(r => { if (!r || (Array.isArray(r) && !r.length)) cancel(); }, cancel);
    }
    return result;
  };
});

Hooks.on("midi-qol.preDamageRoll", workflow => {
  const key = itemKey(workflow?.item);
  const at = cancelledPreviews.get(key);
  if (!at) return true;
  cancelledPreviews.delete(key);
  if ((Date.now() - at > 60000) || workflow.templateUuid) return true;
  ui.notifications.info(`${workflow.item.name}: cancelado.`);
  const cardId = workflow.itemCardId;
  setTimeout(async () => {
    try { await workflow.performState?.(workflow.WorkflowState_Abort); } catch (err) { console.warn(`${MODULE_ID} |`, err); }
    if (cardId) game.messages.get(cardId)?.delete();
  }, 0);
  return false;
});

/* Dead creatures lose the temporary effects others put on them (and the animations that come with those). */
const KEEP_ON_DEATH = ["dead", "unconscious", "prone", "incapacitated", "bleeding"];

function isDead(actor) {
  if (actor.statuses?.has("dead")) return true;
  const hp = actor.system?.attributes?.hp;
  return (actor.type === "npc") && !!hp?.max && (hp.value <= 0);
}

async function clearEffectsOnDeath(actor) {
  if (!game.users.activeGM?.isSelf || !game.settings.get(MODULE_ID, "clearEffectsOnDeath")) return;
  if (!(actor instanceof Actor) || !isDead(actor)) return;
  const ids = actor.effects.filter(effect => {
    if (!effect.isTemporary || KEEP_ON_DEATH.some(s => effect.statuses.has(s))) return false;
    const origin = effect.origin ? fromUuidSync(effect.origin, { strict: false }) : null;
    const source = (origin instanceof Actor) ? origin : (origin?.actor ?? origin?.parent?.actor ?? origin?.parent);
    return (source instanceof Actor) && (source.uuid !== actor.uuid);
  }).map(effect => effect.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
}

Hooks.on("updateActor", (actor, changes) => {
  if (foundry.utils.hasProperty(changes, "system.attributes.hp")) clearEffectsOnDeath(actor);
});
Hooks.on("createActiveEffect", effect => {
  if (effect.statuses.has("dead")) clearEffectsOnDeath(effect.parent);
});

/*
 * Gambit's Premades reactions (Counterspell, Silvery Barbs…) carry the reaction condition "false" because GPS asks for
 * them itself, but Midi still offered them before every attack.
 */
Hooks.on("midi-qol.ReactionFilter", (reactions, options, triggerType, list) => {
  const activityOf = r => {
    if (r instanceof foundry.abstract.DataModel) return r;
    if (r?.activity) return r.activity;
    const uuid = (typeof r === "string") ? r : (r?.uuid ?? r?.itemUuid);
    return uuid ? fromUuidSync(uuid, { strict: false }) : null;
  };
  const gpsOnly = r => String(activityOf(r)?.reactionCondition ?? "").trim() === "false";
  for (let n = reactions.length - 1; n >= 0; n--) if (gpsOnly(reactions[n])) reactions.splice(n, 1);
  if (Array.isArray(list)) for (let n = list.length - 1; n >= 0; n--) if (gpsOnly(list[n])) list.splice(n, 1);
  return reactions.length > 0;
});

/* Reactions without a condition are offered once, when the attack hits (Midi's own default, "isHit"). */
const HIT_TRIGGERS = ["reaction", "reactionhit"];
const offeredReactions = new Map();

Hooks.on("midi-qol.ReactionFilter", (reactions, options, triggerType, list) => {
  if (!game.settings.get(MODULE_ID, "reactionOnce")) return true;
  const workflowId = options?.workflow?.id ?? options?.workflowId;
  // Midi calls the filter twice when the attack hits: first to check (with the workflow), then to prompt (without it).
  const prompting = !options?.workflow;
  const uuidOf = r => r?.uuid ?? r?.activity?.uuid ?? r?.itemUuid ?? r?.item?.uuid;
  const offered = offeredReactions.get(workflowId) ?? new Set();
  const drop = r => {
    const activity = (r instanceof foundry.abstract.DataModel) ? r : (r?.activity ?? null);
    if (activity && !activity.reactionCondition && !HIT_TRIGGERS.includes(triggerType)) return true;
    return offered.has(uuidOf(r));
  };
  const dropped = new Set();
  for (let n = reactions.length - 1; n >= 0; n--) {
    if (!drop(reactions[n])) continue;
    dropped.add(uuidOf(reactions[n]));
    reactions.splice(n, 1);
  }
  // Midi also keeps the activity uuids in a second list.
  if (Array.isArray(list)) {
    for (let n = list.length - 1; n >= 0; n--) if (dropped.has((typeof list[n] === "string") ? list[n] : uuidOf(list[n]))) list.splice(n, 1);
  }
  if (prompting) reactions.forEach(r => offered.add(uuidOf(r)));
  if (workflowId) {
    offeredReactions.set(workflowId, offered);
    // Forget old attacks.
    if (offeredReactions.size > 50) offeredReactions.delete(offeredReactions.keys().next().value);
  }
  return reactions.length > 0;
});

/**
 * Animations that modules ask for from packs this world doesn't have, swapped for one that exists. A beam stretched
 * from one token to another becomes an effect on the token it pointed at.
 */
const REPLACED_ANIMATIONS = {
  // Gambit's Premades Counterspell: dark energy strands on the creature whose spell is countered.
  "animated-spell-effects-cartoon.energy.beam.01": { file: "jb2a.energy_strands.complete.dark_purple02.01", scale: 1.5 }
};

Hooks.once("sequencerReady", () => {
  const play = Sequence.prototype.play;
  Sequence.prototype.play = function(...args) {
    for (const section of this.sections ?? []) {
      const swap = REPLACED_ANIMATIONS[section?._file];
      if (!swap || Sequencer.Database.entryExists(section._file)) continue;
      const target = section._stretchTo?.target ?? section._source;
      section._file = swap.file;
      section._stretchTo = null;
      section._filters = [];
      section._playbackRate = 1;
      if (target) section.atLocation(target);
      section.scaleToObject(swap.scale);
    }
    return play.apply(this, args);
  };
});

/* Gambit's Premades Counterspell's success message expects {itemProperName} but receives itemName ("…you cast undefined…"). */
Hooks.once("ready", () => {
  const messages = game.i18n.translations.GAMBITSPREMADES?.ChatMessages?.Automations?.Spells?.Counterspell;
  if (typeof messages?.CounterspellAutoSuccess === "string") {
    messages.CounterspellAutoSuccess = messages.CounterspellAutoSuccess.replace("{itemProperName}", "{itemName}");
  }
});

/**
 * Somatic spell failure (Slow): a creature with an effect setting `flags.theia-tweaks.somaticFailure` to a percentage
 * rolls a d100 after it casts a spell with a Somatic component (the slot and the action are already spent), before any
 * attack or saving throw. At or under that number the gestures are too slow and the spell fails.
 */
Hooks.on("midi-qol.targetingComplete", async workflow => {
  const item = workflow?.item;
  const actor = workflow?.actor ?? item?.actor;
  if ((item?.type !== "spell") || !item.system.properties?.has("somatic") || !actor) return true;
  const chance = Number(foundry.utils.getProperty(actor, `flags.${MODULE_ID}.somaticFailure`)) || 0;
  if (chance <= 0) return true;
  const roll = await new Roll("1d100").evaluate();
  const failed = roll.total <= chance;
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: failed
      ? `<b>${item.name}</b> falha: os gestos estão lentos demais (d100 ≤ ${chance}).`
      : `<b>${item.name}</b>: os gestos saem a tempo (d100 > ${chance}).`
  });
  return !failed;
});

/* Gambit's Premades' Identify window (DialogV2 "Identify Items Ritually"): the item rows wrapped, with narrow buttons. */
Hooks.once("init", () => {
  const style = document.createElement("style");
  style.id = `${MODULE_ID}-gps-identify`;
  const row = ".application.dialog li.item-list:has(> button.identify-btn)";
  style.textContent = `
    ${row} { display: flex; align-items: center; gap: 8px; padding: 4px 0; border-bottom: 1px solid rgba(255, 255, 255, 0.08); }
    ${row} > div { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
    ${row} > div img { width: 36px; height: 36px; flex: none; border: 0; }
    ${row} > div span { overflow: hidden; text-overflow: ellipsis; }
    ${row} > button.identify-btn { width: auto !important; flex: none; white-space: nowrap; margin-left: auto !important; padding: 0 10px; }`;
  document.head.appendChild(style);
});
Hooks.on("renderDialogV2", app => {
  if (app.element?.querySelector("li.item-list > button.identify-btn")) app.setPosition({ width: Math.max(app.position.width ?? 0, 420), height: "auto" });
});

/* One casting, one concentration: a second "Concentrating" effect from the same spell is merged into the first. */
Hooks.on("createActiveEffect", effect => {
  if (!effect.statuses?.has("concentrating") || !(effect.parent instanceof Actor)) return;
  if (!game.users.activeGM?.isSelf || !game.settings.get(MODULE_ID, "dedupeConcentration")) return;
  // Wait a moment: the dependents of both effects are linked right after they are created.
  setTimeout(async () => {
    const actor = effect.parent;
    const itemOf = e => e.flags?.dnd5e?.item?.id ?? e.origin;
    const same = actor.effects.filter(e => e.statuses.has("concentrating") && (itemOf(e) === itemOf(effect)))
      .sort((a, b) => (a._stats.createdTime ?? 0) - (b._stats.createdTime ?? 0));
    if (same.length < 2) return;
    const [keep, ...extra] = same;
    for (const dup of extra) {
      if (Math.abs((dup._stats.createdTime ?? 0) - (keep._stats.createdTime ?? 0)) > 10000) continue;
      const dependents = dup.getDependents?.() ?? [];
      if (dependents.length) await keep.addDependent(...dependents);
      await dup.update({ "flags.dnd5e.-=dependents": null });
      await dup.delete();
    }
  }, 1500);
});

/**
 * HP alerts for the GM: an actor with `flags.theia-tweaks.hpAlert` (a number, or {value, message}) warns the GM when its
 * hit points drop to that value or below (once per crossing). E.g. Perpetual Mechanical Array at 105: Defensive Array.
 */
Hooks.on("updateActor", (actor, changes, options) => {
  if (!game.users.activeGM?.isSelf || !foundry.utils.hasProperty(changes, "system.attributes.hp")) return;
  const raw = actor.getFlag?.(MODULE_ID, "hpAlert") ?? foundry.utils.getProperty(actor, `flags.${MODULE_ID}.hpAlert`);
  if (raw === undefined || raw === null || raw === "") return;
  const threshold = Number(typeof raw === "object" ? raw.value : raw);
  if (!Number.isFinite(threshold)) return;
  const now = actor.system.attributes.hp.value;
  const before = options?.dnd5e?.hp?.value;
  if (before === undefined || !(before > threshold && now <= threshold)) return;
  const name = actor.token?.name ?? actor.name;
  const message = (typeof raw === "object" && raw.message) ? raw.message : `${name} is at ${threshold} HP or less.`;
  ui.notifications.warn(`${name}: ${now} HP — ${message}`, { permanent: true });
  ChatMessage.create({
    whisper: ChatMessage.getWhisperRecipients("GM"),
    speaker: { alias: "HP Alert" },
    content: `<p><b>${name}</b> dropped to <b>${now} HP</b> (alert at ${threshold}).</p><p>${message}</p>`
  });
  foundry.audio.AudioHelper.play({ src: "sounds/notify.wav", volume: 0.8 }, false);
});

/*
 * Runs a world macro for the damage and initiative hooks. Players may not run script macros, so a macro written by a
 * GM runs directly when the current user cannot execute it (as Midi-QOL does with item macros).
 */
async function runWorldMacro(macro, args) {
  if (macro.canExecute) return macro.execute({ args });
  if (!macro.author?.isGM || macro.type !== "script") return;
  const AsyncFunction = (async function() {}).constructor;
  return new AsyncFunction("args", "scope", macro.command).call(macro, args, { args });
}

/*
 * Damage macros: an effect with the change "flags.theia-tweaks.onDamageMacro" (a world macro name) runs that macro
 * on the client running the attack, after the damage against the creature is worked out and before it is applied.
 * The macro receives { theiaPass: "onDamage", token, actor, ditem, workflow, effect } as args[0] and may change ditem.
 */
Hooks.on("midi-qol.preTargetDamageApplication", async (token, { workflow, ditem } = {}) => {
  const actor = token?.actor;
  if (!actor || !ditem) return;
  for (const effect of actor.appliedEffects) {
    const change = effect.changes.find(c => c.key === `flags.${MODULE_ID}.onDamageMacro`);
    const macro = change?.value ? game.macros.getName(change.value) : null;
    if (!macro) continue;
    try {
      await runWorldMacro(macro, [{ theiaPass: "onDamage", token, actor, ditem, workflow, effect }]);
    } catch (error) {
      console.error(`${MODULE_ID} | ${macro.name}`, error);
    }
  }
});

/*
 * Initiative macros: an item with the flag "flags.theia-tweaks.onInitiativeMacro" (a world macro name) runs that macro
 * when its owner's initiative is rolled (sheet, combat tracker, Epic Rolls), on the active GM's client. The macro
 * receives { theiaPass: "onInitiative", actor, item, combatants } as args[0].
 */
Hooks.on("updateCombatant", async (combatant, changes) => {
  // Runs once, for the active GM, whoever rolled (the macro asks the player through a dialog).
  if (!game.users.activeGM?.isSelf || !("initiative" in changes) || changes.initiative === null) return;
  const actor = combatant.actor;
  for (const item of actor?.items ?? []) {
    const name = item.getFlag(MODULE_ID, "onInitiativeMacro");
    const macro = name ? game.macros.getName(name) : null;
    if (!macro) continue;
    try {
      await runWorldMacro(macro, [{ theiaPass: "onInitiative", actor, item, combatants: [combatant] }]);
    } catch (error) {
      console.error(`${MODULE_ID} | ${macro.name}`, error);
    }
  }
});

/*
 * Summon macros: an item with the flag "flags.theia-tweaks.onSummonMacro" (a world macro name) runs that macro right
 * after one of its activities summons creatures, on the client that summoned them. The macro receives
 * { theiaPass: "onSummon", actor, item, activity, profile, tokens, options } as args[0].
 */
Hooks.on("dnd5e.postSummon", async (activity, profile, tokens, options) => {
  const item = activity?.item;
  const name = item?.getFlag(MODULE_ID, "onSummonMacro");
  const macro = name ? game.macros.getName(name) : null;
  if (!macro) return;
  try {
    await runWorldMacro(macro, [{ theiaPass: "onSummon", actor: item.actor, item, activity, profile, tokens, options }]);
  } catch (error) {
    console.error(`${MODULE_ID} | ${macro.name}`, error);
  }
});

/*
 * Move-away macros: an item with the flag "flags.theia-tweaks.onMoveAwayMacro" (a world macro name) runs that macro, on
 * the active GM's client, when another token in the running combat ends a move farther from its owner's token than it
 * started, within the item's range. The macro receives
 * { theiaPass: "onMoveAway", actor, item, token, mover, before, after } as args[0] (before/after in grid units).
 */
function moveDistance(a, b) {
  return canvas.grid.measurePath([a, b]).distance;
}

Hooks.on("moveToken", async (moverDoc, movement) => {
  if (!game.users.activeGM?.isSelf || !game.combat?.started || moverDoc.parent !== canvas.scene) return;
  const center = (doc, point) => ({
    x: point.x + doc.width * canvas.grid.sizeX / 2,
    y: point.y + doc.height * canvas.grid.sizeY / 2
  });
  const from = center(moverDoc, movement.origin);
  const to = center(moverDoc, movement.destination);
  for (const tokenDoc of canvas.scene.tokens) {
    if (tokenDoc === moverDoc || !tokenDoc.actor) continue;
    for (const item of tokenDoc.actor.items) {
      const name = item.getFlag(MODULE_ID, "onMoveAwayMacro");
      const macro = name ? game.macros.getName(name) : null;
      if (!macro) continue;
      const here = center(tokenDoc, tokenDoc);
      const before = moveDistance(here, from);
      const after = moveDistance(here, to);
      const range = Number(item.system.activities?.find(a => a.range?.value)?.range.value ?? item.system.range?.value);
      if (after <= before || (Number.isFinite(range) && before > range)) continue;
      try {
        await runWorldMacro(macro, [{ theiaPass: "onMoveAway", actor: tokenDoc.actor, item, token: tokenDoc, mover: moverDoc,
          before, after }]);
      } catch (error) {
        console.error(`${MODULE_ID} | ${macro.name}`, error);
      }
    }
  }
});

/*
 * Nearby-hit macros: an item with the flag "flags.theia-tweaks.onNearbyHitMacro" (a world macro name) runs that macro
 * after Midi-QOL checks the hits of an attack roll, once for each creature hit within the item's range of its owner's
 * token (the owner included), on the client running the attack. The macro receives
 * { theiaPass: "onNearbyHit", actor, item, token, target, attacker, workflow } as args[0] and may change
 * workflow.targets / workflow.hitTargets before the damage (Cloud Rune).
 */
Hooks.on("midi-qol.hitsChecked", async workflow => {
  const scene = workflow.token?.document?.parent ?? canvas.scene;
  if (!scene || scene !== canvas.scene || !workflow.hitTargets?.size) return;
  for (const tokenDoc of scene.tokens) {
    const actor = tokenDoc.actor;
    if (!actor || actor === workflow.actor) continue;
    for (const item of actor.items) {
      const name = item.getFlag(MODULE_ID, "onNearbyHitMacro");
      const macro = name ? game.macros.getName(name) : null;
      if (!macro) continue;
      const range = Number(item.system.activities?.find(a => a.range?.value)?.range.value ?? item.system.range?.value) || 30;
      for (const hit of [...workflow.hitTargets]) {
        const target = hit.document ?? hit;
        if (!workflow.hitTargets.has(hit) || target.parent !== scene) continue;
        const distance = globalThis.MidiQOL?.computeDistance?.(tokenDoc.object, target.object, { wallsBlock: false })
          ?? moveDistance(tokenDoc.object.center, target.object.center);
        if (target !== tokenDoc && distance > range) continue;
        try {
          await runWorldMacro(macro, [{ theiaPass: "onNearbyHit", actor, item, token: tokenDoc, target,
            attacker: workflow.token?.document, workflow }]);
        } catch (error) {
          console.error(`${MODULE_ID} | ${macro.name}`, error);
        }
      }
    }
  }
});

/*
 * Dismiss at 0 HP: when a token whose actor has the flag "flags.theia-tweaks.dismissAtZero" drops to 0 Hit Points,
 * the active GM is asked whether to remove it (as Chris's Premades does for its summons).
 */
const dismissAsked = new Set();

async function askDismiss(tokenDoc) {
  if (!game.users.activeGM?.isSelf || !tokenDoc?.actor?.getFlag(MODULE_ID, "dismissAtZero")) return;
  if ((tokenDoc.actor.system.attributes?.hp?.value ?? 1) > 0 || dismissAsked.has(tokenDoc.uuid)) return;
  dismissAsked.add(tokenDoc.uuid);
  try {
    const remove = await foundry.applications.api.DialogV2.confirm({
      window: { title: "Dismiss Summon" },
      content: `<p><b>${tokenDoc.name}</b> dropped to 0 Hit Points. Remove its token?</p>`,
      rejectClose: false
    });
    if (remove && tokenDoc.parent?.tokens.has(tokenDoc.id)) await tokenDoc.delete();
  } finally {
    dismissAsked.delete(tokenDoc.uuid);
  }
}

Hooks.on("updateActor", (actor, changes) => {
  if (foundry.utils.getProperty(changes, "system.attributes.hp.value") === undefined) return;
  for (const token of actor.isToken ? [actor.token] : actor.getActiveTokens(false, true)) askDismiss(token);
});

Hooks.on("updateToken", (tokenDoc, changes) => {
  if (foundry.utils.getProperty(changes, "delta.system.attributes.hp.value") !== undefined) askDismiss(tokenDoc);
});

/*
 * Initiative reroll (Hypervigilance): an effect that sets "flags.theia-tweaks.initiativeReroll" to a number makes the
 * initiative d20 reroll once when it shows that number or lower; the new roll stays.
 */
Hooks.on("dnd5e.preConfigureInitiative", (actor, config) => {
  const below = Number(actor.flags?.[MODULE_ID]?.initiativeReroll);
  if (below > 0) config.options.theiaInitiativeReroll = below;
});

Hooks.once("setup", () => {
  const D20Roll = CONFIG.Dice.D20Roll;
  const configureModifiers = D20Roll?.prototype.configureModifiers;
  if (typeof configureModifiers !== "function") return;
  D20Roll.prototype.configureModifiers = function() {
    configureModifiers.call(this);
    const below = this.options.theiaInitiativeReroll;
    if (!below || !this.validD20Roll) return;
    const modifier = `r<=${below}`;
    if (this.d20.modifiers.includes(modifier)) return;
    this.d20.modifiers.push(modifier);
    this.resetFormula();
  };
});

/*
 * Scheduled lights: an ambient light with the flag "flags.theia-tweaks.schedule" = { on: 19, off: 23 } (hours of the
 * world clock, as SmallTime shows it) is lit only between those hours and hidden the rest of the day. The active GM
 * updates the lights of the viewed and the active scene whenever the world time changes.
 */
function scheduledLightsHour() {
  const c = game.time.components ?? {};
  return (Number(c.hour) || 0) + (Number(c.minute) || 0) / 60;
}

function isInSchedule(hour, { on = 19, off = 23 } = {}) {
  return on <= off ? hour >= on && hour < off : hour >= on || hour < off;
}

async function updateScheduledLights() {
  if (!game.users.activeGM?.isSelf) return;
  const hour = scheduledLightsHour();
  const scenes = new Set([canvas?.scene, game.scenes.active].filter(Boolean));
  for (const scene of scenes) {
    const updates = [];
    for (const light of scene.lights) {
      const schedule = light.getFlag(MODULE_ID, "schedule");
      if (!schedule) continue;
      const hidden = !isInSchedule(hour, schedule);
      if (light.hidden !== hidden) updates.push({ _id: light.id, hidden });
    }
    if (updates.length) await scene.updateEmbeddedDocuments("AmbientLight", updates);
  }
}

Hooks.on("updateWorldTime", () => updateScheduledLights());
Hooks.on("canvasReady", () => updateScheduledLights());

/*
 * Gift scenes (Stylish Relationship Tracker): an NPC can hold flags.theia-tweaks.giftScenes =
 * { "<item name, lower case>": { title, recollection, quote, image } }. When one of those items is given as a Gift,
 * the tracker logs a gift event; the active GM then fills that event with the scene, so the Event Log shows it as a
 * scene recall. With no image, the scene uses the relationship portrait.
 */
const SRT_ID = "stylish-relationship-tracker";
const giftSceneKey = name => String(name ?? "").trim().toLowerCase();
let srtOperations = null;

async function fillGiftScenes(actor) {
  const data = actor.getFlag(SRT_ID, "relationshipData");
  for (const rel of data?.relationships ?? []) {
    for (const ev of rel.events ?? []) {
      if (ev.eventType !== "gift" || ev.recollection || !ev.gift?.itemName || !ev.gift.targetActorUuid) continue;
      const target = await fromUuid(ev.gift.targetActorUuid);
      const scene = target?.getFlag(MODULE_ID, "giftScenes")?.[giftSceneKey(ev.gift.itemName)];
      if (!scene) continue;
      srtOperations ??= await import(`/modules/${SRT_ID}/scripts/core/relationship-operations.js`);
      await srtOperations.updateEvent(actor, rel.id, ev.id, {
        text: scene.title,
        recollection: scene.recollection,
        quote: scene.quote,
        image: scene.image || rel.portrait
      });
    }
  }
}

Hooks.on("updateActor", (actor, changes) => {
  if (!game.users.activeGM?.isSelf || !game.modules.get(SRT_ID)?.active) return;
  if (!foundry.utils.hasProperty(changes, `flags.${SRT_ID}.relationshipData`)) return;
  fillGiftScenes(actor).catch(error => console.error(`${MODULE_ID} | gift scenes`, error));
});

/*
 * Hit points on level up (Theia rule): take the average, or roll; one reroll is allowed and the second result stays.
 * The level-up window counts the rolls of each class level in this session: after the first roll the average can no
 * longer be taken, and after the second roll the roll button is locked. Players can't type a value by hand.
 */
const hpRolls = new Map(); // "actor.item.level" -> rolls made
const hpRollKey = flow => `${flow.advancement?.actor?.id}.${flow.advancement?.item?.id}.${flow.level}`;

Hooks.once("setup", () => {
  const actions = dnd5e?.applications?.advancement?.HitPointsFlow?.DEFAULT_OPTIONS?.actions;
  const rollHitPoints = actions?.rollHitPoints;
  if (typeof rollHitPoints !== "function") return;
  actions.rollHitPoints = async function(event, target) {
    const key = hpRollKey(this);
    const rolls = hpRolls.get(key) ?? 0;
    if (rolls >= 2) return;
    hpRolls.set(key, rolls + 1);
    return rollHitPoints.call(this, event, target);
  };
});

Hooks.on("renderHitPointsFlow", (app, element) => {
  const root = element instanceof HTMLElement ? element : element?.[0];
  if (!root) return;
  const rolls = hpRolls.get(hpRollKey(app)) ?? 0;
  if (!game.user.isGM) root.querySelectorAll('input[name="value"]').forEach(i => { i.readOnly = true; });
  if (rolls >= 1) root.querySelectorAll('[name="useAverage"]').forEach(i => { i.disabled = true; });
  const button = root.querySelector('[data-action="rollHitPoints"]');
  if (!button) return;
  if (rolls >= 2) {
    button.disabled = true;
    button.dataset.tooltip = "Reroll already used: the second result stays.";
  } else if (rolls === 1) {
    button.dataset.tooltip = "One reroll left. If you reroll, you must keep the new result.";
  }
});

// ------------------------------------------------------------------------------------------------------------------
// Frenzied Madness stacks as token statuses. Theia_Frenzied_Madness keeps one "Frenzied Madness (n/5)" effect with
// flags.theia-tweaks.madness = n; statuses 1–4 let the GM set the stacks from the token HUD. Picking a level from the
// HUD replaces the creature's current madness effect with that level.
const MADNESS_LEVELS = [1, 2, 3, 4];
const madnessStatus = n => `frenzied-madness-${n}`;

// Registered on "ready": other modules rebuild CONFIG.statusEffects during init/setup.
Hooks.once("ready", () => {
  for (const n of MADNESS_LEVELS) {
    if (CONFIG.statusEffects.some(s => s.id === madnessStatus(n))) continue;
    CONFIG.statusEffects.push({
      id: madnessStatus(n),
      name: `Frenzied Madness (${n}/5)`,
      img: `Atlantis/icons/frenzied-madness-${n}.webp`
    });
  }
});

Hooks.on("createActiveEffect", async (effect, options, userId) => {
  if (userId !== game.user.id) return;
  const actor = effect.parent;
  if (!(actor instanceof Actor)) return;
  const level = MADNESS_LEVELS.find(n => effect.statuses?.has(madnessStatus(n)));
  if (!level || effect.getFlag(MODULE_ID, "madness") !== undefined) return;
  // Picked from the HUD: drop the old madness effect and turn this one into the macro's effect.
  const old = actor.effects.filter(e => e.id !== effect.id && e.getFlag(MODULE_ID, "madness") !== undefined);
  if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old.map(e => e.id));
  await effect.update({
    name: `Frenzied Madness (${level}/5)`,
    description: "<p>The yellow light of the Frenzied Flame flickers behind the eyes. At 5 stacks the madness bursts (3d10 Psychic, Stunned until the end of the creature's next turn). Fades on a Short or Long Rest.</p>",
    [`flags.${MODULE_ID}.madness`]: level,
    "flags.dae.specialDuration": ["shortRest", "longRest"]
  });
});

// Keep the madness effect's status in step with its stack count, however it was created (the macro's effect helper
// drops `statuses`), so the token HUD always highlights the current level.
const madnessLevelStatus = n => madnessStatus(Math.min(Math.max(Number(n) || 1, 1), 4));
Hooks.on("preCreateActiveEffect", (effect, data) => {
  const n = foundry.utils.getProperty(data, `flags.${MODULE_ID}.madness`);
  if (n === undefined || effect.statuses?.has(madnessLevelStatus(n))) return;
  effect.updateSource({ statuses: [madnessLevelStatus(n)] });
});
Hooks.on("preUpdateActiveEffect", (effect, changes) => {
  const n = foundry.utils.getProperty(changes, `flags.${MODULE_ID}.madness`);
  if (n === undefined) return;
  changes.statuses = [madnessLevelStatus(n)];
});

// ------------------------------------------------------------------------------------------------------------------
// Scene lights switch (GM). One button in the Token and Lighting controls turns every light of the viewed scene off
// or back on. Lights are switched off by hiding them, so neither the scene's darkness nor the world time can light
// them again until the GM presses the button again. Lights that were already hidden stay hidden.
const LIGHTS_OFF = "lightsOff";

async function switchSceneLights(scene, off) {
  if (!scene || !game.user.isGM) return;
  const updates = off
    ? scene.lights.filter(l => !l.hidden).map(l => ({ _id: l.id, hidden: true, [`flags.${MODULE_ID}.switchedOff`]: true }))
    : scene.lights.filter(l => l.getFlag(MODULE_ID, "switchedOff"))
      .map(l => ({ _id: l.id, hidden: false, [`flags.${MODULE_ID}.-=switchedOff`]: null }));
  if (updates.length) await scene.updateEmbeddedDocuments("AmbientLight", updates);
  await scene.setFlag(MODULE_ID, LIGHTS_OFF, off);
}

Hooks.on("getSceneControlButtons", controls => {
  if (!game.user.isGM) return;
  const off = !!canvas.scene?.getFlag(MODULE_ID, LIGHTS_OFF);
  const tool = {
    name: "theiaSceneLights",
    order: 99,
    title: off ? "Scene lights are off: turn them back on" : "Turn every light of this scene off",
    icon: off ? "fa-regular fa-lightbulb" : "fa-solid fa-lightbulb",
    toggle: true,
    active: off,
    onChange: (event, active) => switchSceneLights(canvas.scene, active).then(() => ui.controls.render())
  };
  for (const group of [controls.tokens, controls.lighting]) {
    if (group?.tools) group.tools.theiaSceneLights = { ...tool };
  }
});

/* -------------------------------------------- */
/*  Find Familiar: recast replaces the familiar */
/* -------------------------------------------- */
// CPR's Find Familiar refuses to cast while a familiar exists ("A familiar is already summoned"),
// which also leaves the spell stuck if the familiar's token was deleted by hand. RAW, casting again
// replaces the familiar's form, so: confirm, dismiss the old familiar through CAT, then cast normally.
const FIND_FAMILIAR_IDENTIFIER = "find-familiar";

async function confirmFamiliarRecast(activity) {
  const item = activity?.item;
  if ((item?.system?.identifier !== FIND_FAMILIAR_IDENTIFIER) || (activity.identifier !== FIND_FAMILIAR_IDENTIFIER)) return true;
  const summonUtils = globalThis.cat?.utils?.summonUtils;
  if (!summonUtils?.getSummonsBySource) return true;
  const summons = summonUtils.getSummonsBySource(item);
  if (!summons.length) return true;
  const names = [...new Set(summons.map(s => s.actor?.name).filter(Boolean))].join(", ") || "a familiar";
  const content = `${item.actor?.name ?? "This creature"} already has a familiar (${names}). Casting ${item.name} again dismisses it and summons a new one. Continue?`;
  const confirm = globalThis.cat?.utils?.dialogUtils?.confirm;
  const ok = confirm ? await confirm(item.name, content) : await foundry.applications.api.DialogV2.confirm({ window: { title: item.name }, content: `<p>${content}</p>` });
  if (!ok) return false;
  for (const summon of summons) {
    try { await summonUtils.deleteSummon(summon); }
    catch (err) { console.warn(`${MODULE_ID} | Could not dismiss old familiar`, err); }
  }
  return true;
}

Hooks.once("ready", () => {
  if (!game.modules.get("lib-wrapper")?.active || !globalThis.cat) return;
  libWrapper.register(MODULE_ID, "CONFIG.DND5E.activityTypes.utility.documentClass.prototype.use", async function (wrapped, ...args) {
    if (!(await confirmFamiliarRecast(this))) return;
    return wrapped(...args);
  }, "MIXED");
});

/* -------------------------------------------- */
/*  Monk strikes in the Optional Bonus dialog   */
/* -------------------------------------------- */
// Empowered Strikes (Force) and Draconic Strike (acid, cold, fire, lightning, poison) only change an Unarmed
// Strike's damage type. Chris's Premades asks for each in its own dialog, one after the other. This CAT macro
// offers both as entries of the "Optional Bonus" damage dialog instead; the picked type replaces the roll's type.
// The items point at it with flags.cat.macros.roll = [{ source: "theia-tweaks", identifier: "theiaMonkStrike" }].
const MONK_STRIKE = "theiaMonkStrike";
const MONK_STRIKE_TYPES = {
  "empowered-strikes": ["force"],
  "draconic-strike": ["acid", "cold", "fire", "lightning", "poison"]
};

async function monkStrikeOffer({ document: item, workflow }) {
  const types = MONK_STRIKE_TYPES[item?.system?.identifier];
  if (!types || (workflow.item?.system?.identifier !== "unarmed-strike")) return;
  if (!(workflow.hitTargets?.size ?? workflow.hitTargets?.count)) return;
  return new cat.lib.DamageBonus(item, { formula: "0", optional: true, type: types }).withOnUse(async ({ workflow: wf, bonus }) => {
    wf[MONK_STRIKE] = bonus?.damageType ?? types[0];
  });
}

async function monkStrikeConvert({ workflow }) {
  const type = workflow[MONK_STRIKE];
  if (!type) return;
  workflow[MONK_STRIKE] = null;
  const rolls = await Promise.all(workflow.damageRolls.map(r => cat.utils.rollUtils.getChangedDamageRoll(r, type)));
  await workflow.setDamageRolls(rolls);
}

Hooks.once("setup", () => {
  if (!game.modules.get("cat")?.active || !globalThis.cat?.api?.registerFnMacro) return;
  cat.api.registerFnMacro({
    source: MODULE_ID, identifier: MONK_STRIKE, rules: "all",
    roll: [
      { pass: "actorOptionalBonusDamage", macro: monkStrikeOffer, priority: 250 },
      { pass: "actorDamageRollComplete", macro: monkStrikeConvert, priority: 500 }
    ]
  });
});

// Monk "On Hit": Stunning Strike and Punch and Grab happen at the same time after a hit, so the player picks which
// to use and in what order. This replaces Chris's Premades' Stunning Strike prompt (its macro is removed from the
// feature's activity, flags.cat.macros.roll = []); the save and the effects for a successful save follow CPR's macro.
// Both are asked once the attack's workflow is complete. Punch and Grab is found by identifier "punch-and-grab".
const PUNCH_AND_GRAB_SIZES = ["tiny", "sm", "med"];

function monkTurnKey() {
  const combat = game.combat;
  return combat?.started ? `${combat.id}-${combat.round}-${combat.turn}` : null;
}

function stunningStrikeOption(workflow, actor) {
  const feature = actor.items.find(i => i.system.identifier === "stunning-strike");
  const activity = feature?.system.activities.find(a => a.type === "save");
  if (!activity || (activity.flags?.cat?.macros?.roll?.length)) return null; // still on CPR's own prompt
  if (!feature.system.uses?.value || (workflow.item?.uuid === feature.uuid)) return null;
  if (!["weapon", "unarmed"].includes(workflow.activity?.attack?.type?.classification)) return null;
  const focus = actor.items.find(i => i.system.identifier === "monks-focus");
  if (!focus?.system.uses?.value) return null;
  const item = workflow.item;
  const type = item.system.type?.value;
  const unarmed = (type === "unarmed") || (item.system.identifier === "unarmed-strike");
  if (!unarmed && (type === "natural")) return null;
  if (["martialM", "martialR"].includes(type) && !item.system.properties?.has("lgt")) return null;
  const targets = [...(workflow.hitTargets ?? [])].map(t => t.document ?? t).filter(t => t.actor
    && (t.actor.system.attributes.hp.value > 0)
    && !t.actor.effects.some(e => e.flags?.cat?.identifier === "stunning-strike"));
  if (!targets.length) return null;
  return { feature, activity, targets };
}

function punchAndGrabOption(workflow, actor) {
  if ((workflow.item?.system?.identifier !== "unarmed-strike") || (workflow.activity?.type !== "attack")) return null;
  const feature = actor.items.find(i => i.system.identifier === "punch-and-grab");
  if (!feature) return null;
  const hits = [...(workflow.hitTargets ?? [])];
  if (hits.length !== 1) return null;
  const target = hits[0].document ?? hits[0];
  if (!PUNCH_AND_GRAB_SIZES.includes(target.actor?.system.traits?.size) || target.actor?.statuses?.has("grappled")) return null;
  const combat = game.combat;
  if (combat?.started && (combat.combatant?.actor?.id !== actor.id)) return null;
  const turnKey = monkTurnKey();
  if (turnKey && (actor.getFlag(MODULE_ID, "punchAndGrab") === turnKey)) return null;
  const grapple = workflow.item.system.activities.find(a => /grapple/i.test(a.name));
  if (!grapple) return null;
  return { feature, grapple, target, turnKey };
}

async function useStunningStrike({ feature, activity, targets }) {
  const result = await cat.utils.workflowUtils.syntheticActivityRoll(activity, targets);
  const saved = result?.saves?.documents ?? [...(result?.saves ?? [])].map(t => t.document ?? t);
  if (!saved?.length) return;
  const effects = feature.effects.filter(e => !activity.effects.some(a => a._id === e.id)).map(e => {
    const data = e.toObject();
    foundry.utils.setProperty(data, "flags.dae.activity", activity.uuid);
    data.origin = e.uuid;
    data.duration = { expiry: "sourceStart", units: "rounds", value: 1 };
    return data;
  });
  if (!effects.length) return;
  await Promise.all(saved.map(t => t.actor ? cat.utils.effectUtils.createEffects(t.actor, effects) : null));
}

async function usePunchAndGrab({ grapple, target, turnKey }, workflow) {
  if (turnKey) await workflow.actor.setFlag(MODULE_ID, "punchAndGrab", turnKey);
  await MidiQOL.completeActivityUse(grapple, { consume: false, midiOptions: { targetUuids: [target.uuid], workflowOptions: { autoRollDamage: "always" } } }, { configure: false }, {});
  await game.macros.getName("Theia_Grapple_Latch")?.execute({ grappler: workflow.token?.document ?? workflow.token, target });
}

// The player drags the features they want into the "Use, in this order" box (top to bottom = order); features left
// in "Available" are not used. Clicking a card also moves it between the boxes. Returns the ordered keys, or null.
async function askMonkOnHit(options) {
  const esc = foundry.utils.escapeHTML;
  const card = o => `<div class="theia-onhit-card" data-key="${o.key}"
      style="display:flex;align-items:center;gap:0.5em;padding:0.35em 0.5em;margin:0.25em 0;border:1px solid var(--color-border-light-2, #777);border-radius:4px;background:rgba(0,0,0,0.25);cursor:grab;touch-action:none;user-select:none;">
      <i class="fa-solid fa-grip-vertical" style="opacity:0.6;"></i>
      <img src="${o.img}" alt="" style="width:26px;height:26px;border:none;flex:none;">
      <span style="flex:1;"><strong>${esc(o.name)}</strong><br><small>${esc(o.hint)}</small></span>
      <span class="theia-onhit-rank" style="font-weight:bold;min-width:1.2em;text-align:right;"></span></div>`;
  const zone = (cls, label, hint, inner) => `<fieldset style="margin:0.4em 0;padding:0.4em;">
      <legend>${label}</legend><div class="${cls}" style="min-height:56px;padding:0.2em;border:1px dashed var(--color-border-light-2, #777);border-radius:4px;">${inner}
      <p class="theia-onhit-empty" style="margin:0.6em;text-align:center;opacity:0.6;font-size:0.9em;">${hint}</p></div></fieldset>`;
  const content = zone("theia-onhit-use", "Use, in this order", "Drag features here (top runs first). Leave empty to use none.", "")
    + zone("theia-onhit-available", "Available", "", options.map(card).join(""));

  const refresh = root => {
    for (const box of root.querySelectorAll(".theia-onhit-use, .theia-onhit-available")) {
      const cards = [...box.querySelectorAll(".theia-onhit-card")];
      box.querySelector(".theia-onhit-empty").style.display = cards.length ? "none" : "";
      cards.forEach((c, i) => { c.querySelector(".theia-onhit-rank").textContent = box.classList.contains("theia-onhit-use") ? `${i + 1}` : ""; });
    }
  };
  // Pointer-based dragging (works the same with any mouse or pen): the card follows the pointer between and within
  // the boxes; a press without movement is a click, which moves the card to the other box.
  const setup = (event, dialog) => {
    const root = dialog.element;
    const boxAt = (x, y) => document.elementFromPoint(x, y)?.closest?.(".theia-onhit-use, .theia-onhit-available");
    const place = (card, box, y) => {
      const after = [...box.querySelectorAll(".theia-onhit-card")].filter(c => c !== card)
        .find(c => y < c.getBoundingClientRect().top + (c.offsetHeight / 2));
      box.insertBefore(card, after ?? box.querySelector(".theia-onhit-empty"));
      refresh(root);
    };
    root.querySelectorAll(".theia-onhit-card").forEach(card => {
      card.addEventListener("pointerdown", down => {
        if (down.button !== 0) return;
        down.preventDefault();
        let moved = false;
        const move = ev => {
          if (!moved && (Math.hypot(ev.clientX - down.clientX, ev.clientY - down.clientY) < 5)) return;
          if (!moved) { moved = true; card.style.opacity = "0.6"; card.style.cursor = "grabbing"; }
          card.style.pointerEvents = "none";
          const box = boxAt(ev.clientX, ev.clientY);
          card.style.pointerEvents = "";
          if (box) place(card, box, ev.clientY);
        };
        const up = ev => {
          document.removeEventListener("pointermove", move, true);
          document.removeEventListener("pointerup", up, true);
          document.removeEventListener("pointercancel", up, true);
          if (moved && ev?.clientY !== undefined) move(ev);
          card.style.opacity = ""; card.style.cursor = "grab";
          if (!moved) {
            const target = card.closest(".theia-onhit-use") ? root.querySelector(".theia-onhit-available") : root.querySelector(".theia-onhit-use");
            target.insertBefore(card, target.querySelector(".theia-onhit-empty"));
          }
          refresh(root);
        };
        document.addEventListener("pointermove", move, true);
        document.addEventListener("pointerup", up, true);
        document.addEventListener("pointercancel", up, true);
      });
    });
    refresh(root);
  };
  return foundry.applications.api.DialogV2.wait({
    window: { title: "On Hit", icon: "fa-solid fa-hand-fist" },
    position: { width: 400 },
    content,
    render: setup,
    buttons: [
      { action: "cancel", label: "Cancel", icon: "fa-solid fa-xmark", callback: () => [] },
      { action: "ok", label: "Confirm", icon: "fa-solid fa-check", default: true,
        callback: (event, button, dialog) => [...(dialog.element ?? button.form).querySelectorAll(".theia-onhit-use .theia-onhit-card")].map(c => c.dataset.key) }
    ],
    rejectClose: false
  });
}

Hooks.on("midi-qol.RollComplete", async workflow => {
  const actor = workflow?.actor;
  if (!actor?.isOwner || !(workflow.hitTargets?.size ?? workflow.hitTargets?.count)) return;
  if (!globalThis.cat?.utils?.workflowUtils) return;
  const stun = stunningStrikeOption(workflow, actor);
  const grab = punchAndGrabOption(workflow, actor);
  if (!stun && !grab) return;
  const confirm = cat.utils.dialogUtils.confirm;
  let order;
  if (stun && grab) {
    order = await askMonkOnHit([
      { key: "stun", name: stun.feature.name, img: stun.feature.img, hint: `${stun.targets.map(t => t.name).join(", ")} makes a Constitution save (1 Focus Point).` },
      { key: "grab", name: grab.feature.name, img: grab.feature.img, hint: `Grapple ${grab.target.name} too (once per turn).` }
    ]);
  }
  else if (stun) order = (await cat.utils.dialogUtils.confirmUseItem(stun.feature)) ? ["stun"] : [];
  else order = (await confirm(grab.feature.name, `Grapple ${foundry.utils.escapeHTML(grab.target.name)} too? Once per turn; the target makes the Grapple saving throw.`)) ? ["grab"] : [];
  for (const step of order ?? []) {
    if ((step === "stun") && stun) await useStunningStrike(stun);
    if ((step === "grab") && grab) await usePunchAndGrab(grab, workflow);
  }
});

// The dialog tags a formula-0 bonus "Rider". Show what our riders do instead, keep it through the dialog's partial
// re-renders, and let only one damage type change (Force or elemental) be picked at a time.
const THEIA_RIDER_TAGS = {
  "Empowered Strikes": () => ({ label: CONFIG.DND5E.damageTypes.force.label, icon: CONFIG.DND5E.damageTypes.force.icon }),
  "Draconic Strike": () => null
};
const THEIA_EXCLUSIVE_RIDERS = ["Empowered Strikes", "Draconic Strike"];

function theiaRiderRows(root) {
  const rows = {};
  for (const span of root?.querySelectorAll?.("label > span") ?? []) {
    const name = span.textContent.trim();
    if (name in THEIA_RIDER_TAGS) rows[name] = span.closest(".form-group");
  }
  return rows;
}

function applyTheiaRiderTags(root) {
  for (const [name, group] of Object.entries(theiaRiderRows(root))) {
    const tag = group?.querySelector(".tags .cat-combobox-tag#formula");
    if (!tag || (tag.dataset.tooltip !== "CAT.OptionalBonus.Rider.Hint")) continue;
    const info = THEIA_RIDER_TAGS[name]();
    if (!info) { tag.remove(); continue; }
    tag.dataset.tooltip = info.label;
    tag.style.display = "inline-flex";
    tag.style.alignItems = "center";
    tag.style.gap = "0.25em";
    tag.style.whiteSpace = "nowrap";
    tag.innerHTML = `<img src="${info.icon}" alt="" style="height:1.1em;width:1.1em;flex:none;border:none;margin:0;"><span>${foundry.utils.escapeHTML(game.i18n.localize(info.label))}</span>`;
  }
}

// Keep only the most recently ticked of the exclusive riders. The dialog re-renders after each change and restores
// its own state, so this runs again after every DOM change and a moment after each change event.
function enforceTheiaExclusiveRiders(root) {
  const rows = theiaRiderRows(root);
  const boxes = THEIA_EXCLUSIVE_RIDERS.map(n => [n, rows[n]?.querySelector(".form-fields > input[type=checkbox]")]).filter(([, b]) => b?.checked);
  if (boxes.length < 2) return;
  const keep = root.dataset.theiaLastRider;
  if (!keep) return;
  for (const [name, box] of boxes) if (name !== keep) box.click();
}

function renameTheiaDamageDialog(root) {
  const rows = theiaRiderRows(root);
  if (!THEIA_EXCLUSIVE_RIDERS.some(n => rows[n])) return;
  const title = root.querySelector("header .title, .window-title");
  if (title && (title.textContent !== "Damage Change")) title.textContent = "Damage Change";
}

Hooks.on("renderApplicationV2", (app, element) => {
  if (!String(app.id ?? "").startsWith("cat-dialog-app")) return;
  const root = element ?? app.element;
  if (!root) return;
  const refresh = () => { applyTheiaRiderTags(root); renameTheiaDamageDialog(root); enforceTheiaExclusiveRiders(root); };
  refresh();
  if (root.dataset.theiaRiders) return;
  root.dataset.theiaRiders = "1";
  new MutationObserver(refresh).observe(root, { childList: true, subtree: true, characterData: true });
  // Capture phase: the dialog stops these events before they bubble back up to its root.
  const onToggle = event => {
    const box = event.target;
    if (!(box instanceof HTMLInputElement) || (box.type !== "checkbox") || !box.checked) return;
    const rows = theiaRiderRows(root);
    const mine = THEIA_EXCLUSIVE_RIDERS.find(n => rows[n]?.contains(box));
    if (!mine) return;
    root.dataset.theiaLastRider = mine;
    for (const delay of [0, 100, 300]) setTimeout(() => enforceTheiaExclusiveRiders(root), delay);
  };
  root.addEventListener("change", onToggle, true);
  root.addEventListener("click", onToggle, true);
});

/* -------------------------------------------- */
/*  Monk movement: Step of the Wind trail       */
/* -------------------------------------------- */
// Chris's Premades makes Step of the Wind / Patient Defense pick the whole path at once. Instead (with its
// movementAnimation macro removed from those activities), using one marks the monk until the end of the turn,
// and every move made while marked plays the dash trail, so the monk moves normally and can stop anywhere.
const MONK_MOVE_ACTIVITIES = new Set([
  "step-of-the-wind-dash", "step-of-the-wind-dash-disengage", "step-of-the-wind-disengage",
  "patient-defense-disengage", "patient-defense-disengage-dodge"
]);

Hooks.on("midi-qol.RollComplete", async workflow => {
  const activity = workflow?.activity;
  const actor = workflow?.actor;
  if (!actor?.isOwner || !MONK_MOVE_ACTIVITIES.has(activity?.identifier)) return;
  const old = actor.effects.filter(e => e.getFlag(MODULE_ID, "monkMovement"));
  if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old.map(e => e.id));
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: activity.name.replace(/\s*\(.*\)\s*$/, ""),
    img: workflow.item?.img,
    origin: workflow.item?.uuid,
    // No duration value: Foundry 14 only expires an effect at its expiry event once its duration has run out.
    duration: { value: null, units: "seconds", expiry: "turnEnd" },
    flags: { [MODULE_ID]: { monkMovement: true } }
  }]);
});

function playMonkTrail(tokenDoc, from, to) {
  const size = tokenDoc.parent?.grid?.size ?? canvas.grid.size;
  const half = { x: (tokenDoc.width * size) / 2, y: (tokenDoc.height * size) / 2 };
  const a = { x: from.x + half.x, y: from.y + half.y };
  const b = { x: to.x + half.x, y: to.y + half.y };
  if ((a.x === b.x) && (a.y === b.y)) return;
  const grey = { saturate: -1, brightness: 0 };
  new Sequence({ moduleName: MODULE_ID })
    .effect().file("animated-spell-effects-cartoon.smoke.01").atLocation(a).rotateTowards(b)
      .size(size * 1.75 * tokenDoc.width).belowTokens().opacity(0.65).filter("ColorMatrix", grey).spriteRotation(-90)
    .effect().file("jb2a.energy_strands.range.standard.grey").atLocation(a).stretchTo(b).belowTokens()
      .opacity(0.5).repeats(3, 50, 50).filter("ColorMatrix", grey).randomizeMirrorY().fadeOut(200)
    .effect().file("animated-spell-effects-cartoon.magic.mind sliver").delay(50).atLocation(a).stretchTo(b)
      .belowTokens().filter("ColorMatrix", { saturate: -1 }).randomizeMirrorY().fadeOut(200)
    .effect().file("jb2a.smoke.puff.side.dark_black.4").delay(250).atLocation(b).rotateTowards(a)
      .size(size * 2 * tokenDoc.width).fadeOut(200).filter("ColorMatrix", grey).spriteRotation(180)
    .play();
}

Hooks.on("moveToken", (tokenDoc, movement, operation, user) => {
  if ((user?.id ?? user) !== game.user.id) return;
  if (!globalThis.Sequence || !game.modules.get("sequencer")?.active) return;
  if (!tokenDoc.actor?.effects.some(e => !e.disabled && e.getFlag(MODULE_ID, "monkMovement"))) return;
  const points = [movement.origin, ...(movement.passed?.waypoints ?? [])].filter(p => p && Number.isFinite(p.x));
  for (let i = 1; i < points.length; i++) playMonkTrail(tokenDoc, points[i - 1], points[i]);
});

/* -------------------------------------------- */
/*  Socketed gems: guard for updates in bulk    */
/* -------------------------------------------- */

/**
 * SC Simple Sockets strips an item's activities and effects when it stops being a gem. It keeps a single "was a gem"
 * answer per update, so when several items are updated together (a level-up) and the last one is a loose gem, every
 * other item is taken for an ex-gem and stripped. When an item's gem state doesn't change, this tells Simple Sockets to
 * leave the contents of that update alone. Turning one item into a gem, or back, still works as before.
 */
function guardGemLifecycle(item, changes, options) {
  const sockets = options?.[SOCKETS_ID];
  if (!sockets?.gemTransition) return;
  if (!sockets.theiaGuard) {
    const { wasGem, willBeGem } = sockets.gemTransition;
    if (sockets.skipGemLifecycle || (wasGem !== willBeGem)) return;
    sockets.skipGemLifecycle = sockets.theiaGuard = true;
    return;
  }
  // With the guard on, Simple Sockets reads the gem subtype of the next items from their type alone: keep the stored one.
  const get = foundry.utils.getProperty;
  const typeChanged = ["type", "system.type.value", "system.type.subtype"].some(path => {
    const next = get(changes, path);
    return (next !== undefined) && (next !== get(item, path));
  });
  if (!typeChanged) foundry.utils.setProperty(changes, `flags.${SOCKETS_ID}.gemSubtype`, get(item, `flags.${SOCKETS_ID}.gemSubtype`) ?? null);
}

// Registered at setup so that it runs after Simple Sockets' own hook.
Hooks.once("setup", () => {
  if (game.modules.get(SOCKETS_ID)?.active) Hooks.on("preUpdateItem", guardGemLifecycle);
});
