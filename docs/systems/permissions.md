# Permission System

Source files:
- `packages/shared/src/permissions.ts` — Bit definitions, constants
- `packages/server/src/utils/permissions.ts` — Server-side resolution
- `packages/web/src/utils/permissions.ts` — Client-side helpers

Storage: Bigint decimal strings in SQLite TEXT columns (bigint not JSON-safe).
See "Stored form" for the exact form.

## Stored form

A permissions value (`roles.permissions`, override `allow` and `deny`) is a
canonical non-negative decimal string: `permissionsToString` of the bits, no
sign, no leading zeros, no spaces, no hex. It is also the only wire form a
write accepts: `parsePermissionString` in `packages/shared/src/permissions.ts`
takes a string matching `^(0|[1-9][0-9]*)$` and nothing else, and the role
routes (`POST`/`PATCH /spaces/:id/roles`, refusal `400 permissions_invalid`)
and the override routes (`PUT /channels/:id/overrides`,
`PUT /categories/:id/overrides`, refusal `400 override_bits_invalid`) parse
through it. An override write that leaves out `allow` or `deny` sets no bits
there. Every released client sends exactly these strings.

Before this rule the override routes stored whatever `BigInt()` accepted, and
older role routes the request's string as given, so an old database can hold
`"0x10"`, `" 8"`, `"-1"`, a legacy JSON name list or NULL. A boot pass,
`normalizeStoredPermissions` (`server/src/db/permissionStrings.ts`), rewrites
each to `canonicalPermissionString`: the value as `stringToPermissions` reads
it, so every check gives the same answer; a negative value, which reads as
every bit, becomes the defined bits (`& ALL_PERMISSIONS`). Before its first
rewrite the database is snapshotted (deployment.md, "Pre-migration
snapshot"). A value
`stringToPermissions` cannot read in full (text that is neither an integer
nor a JSON list of permission names, or a list naming something that is not
a permission) is logged as it is replaced, with its table, row key, column
and old text, so it can be put back by hand. It logs how many values it
rewrote and is a no-op once applied, so each such value is logged once.
`db/permissionStrings.resolution.test.ts` seeds a space with roles and
overrides in each of these forms and checks that `computePermissions` gives
every member the same defined bits in the space and in every channel before
and after the pass.


---

## Permission Bits

| Bit | Name | Description |
|-----|------|-------------|
| 0 | ADMINISTRATOR | Full access, bypasses all checks |
| 1 | VIEW_CHANNEL | See channel, read messages |
| 2 | MANAGE_CHANNELS | Create/edit/delete channels + categories |
| 3 | MANAGE_ROLES | Create/edit/delete roles, assign roles |
| 4 | MANAGE_SPACE | Edit space settings, manage join requests |
| 5 | CREATE_INVITE | Generate invite codes |
| 6 | KICK_MEMBERS | Remove members |
| 7 | BAN_MEMBERS | Ban members |
| 10 | SEND_MESSAGES | Post in text channels |
| 11 | MANAGE_MESSAGES | Delete others' messages |
| 12 | ATTACH_FILES | Upload files |
| 13 | READ_MESSAGE_HISTORY | View message history |
| 14 | ADD_REACTIONS | Add emoji reactions |
| 15 | MENTION_EVERYONE | Send `@everyone`, `@here` and mentions of any role; roles marked mentionable need no bit (see "Mass mentions") |
| 20 | CONNECT | Join voice channels |
| 21 | SPEAK | Transmit audio |
| 22 | MUTE_MEMBERS | Space-mute others |
| 23 | DEAFEN_MEMBERS | Space-deafen others |
| 24 | MOVE_MEMBERS | Move between voice channels |
| 25 | STREAM | Screen share |
| 26 | DISCONNECT_MEMBERS | Disconnect from voice |

**Default @everyone:** VIEW_CHANNEL, SEND_MESSAGES, CREATE_INVITE, CONNECT, SPEAK, ATTACH_FILES, READ_MESSAGE_HISTORY, ADD_REACTIONS, STREAM. MENTION_EVERYONE is not a default: it is granted per role.

---

## Resolution Algorithm

`computePermissions(userId, spaceId, channelId?)` → bigint

### Step 1: Owner/Admin Check
- Space owner OR instance admin (`isAdmin === 1`) → return ALL_PERMISSIONS

### Step 1b: Membership Gate
- If the user is **not** a member of the space (`getMember` returns nothing) → return `0n`
- A non-member has no permissions in a space they have not joined. Without this,
  the @everyone role in Step 2 would leak default member rights (VIEW_CHANNEL,
  READ_MESSAGE_HISTORY, CREATE_INVITE, …) to any authenticated non-member —
  allowing them to read channels and mint invite codes for spaces they never
  joined. Owner and instance admin are already resolved in Step 1, so they are
  unaffected.

### Step 2: Compute Base (space-level)
- Start with @everyone role permissions (role where `id === spaceId`)
- OR together all permissions from user's assigned roles
- If ADMINISTRATOR bit set → return ALL_PERMISSIONS

### Step 3: Apply Overrides (if channelId provided)

Three tiers, each applied category-first then channel-second:

**Tier 1 — @everyone override** (targetType='role', targetId=spaceId):
```
if categoryOverride: base = (base & ~deny) | allow
if channelOverride:  base = (base & ~deny) | allow
```

**Tier 2 — Role overrides** (combined across all assigned roles):
```
catAllow = 0, catDeny = 0
for each role: catAllow |= roleOverride.allow; catDeny |= roleOverride.deny
base = (base & ~catDeny) | catAllow

chanAllow = 0, chanDeny = 0
for each role: chanAllow |= roleOverride.allow; chanDeny |= roleOverride.deny
base = (base & ~chanDeny) | chanAllow
```

**Tier 3 — Member override** (targetType='member', targetId=userId):
```
if categoryOverride: base = (base & ~deny) | allow
if channelOverride:  base = (base & ~deny) | allow
```

**Key rule:** Channel bits always win — applied after category, overwriting conflicting bits. Deny applied first (clears bits), then allow (sets bits).

---

## Private channels and categories

"Private" is not stored on its own. A channel or category is private when its
own @everyone override (`targetType = 'role'`, `targetId` = the space id)
denies View Channels; a member override whose id happens to equal the space id
does not count, and the deny is read with `stringToPermissions`, as every
permission check reads it. The rule is written once, in
`packages/shared/src/permissions.ts`:

| Function | Purpose |
|----------|---------|
| `isHiddenFromEveryone(overrides, spaceId)` | The rule, on the override rows of one channel or category |
| `idsHiddenFromEveryone(rows, entityIdOf, spaceIdOf)` | The ids it holds for, over the rows of several channels or categories, each read against its own space |

Every `isPrivate` the server sends comes from it: the `ready` payload
(channels and categories, overrides of all the user's spaces read in one
pass), `GET /api/spaces/:id`, `channel_updated` after a visibility change,
`category_updated` and `channel_layout_updated`. The client derives the
Private switch in channel and category settings, and the private-category
note in the permissions editor, from the same function (re-exported by
`web/src/utils/permissions.ts`). So the lock icon cannot disagree between
views.

---

## Role hierarchy

A role's `position` ranks it: higher is more senior. `@everyone` (id = space
id) is always 0; every other role has its own position from 1 up, so no two
roles tie. A member's **rank** is the highest position among their roles, 0
with none.

Moderating another member needs a strictly higher rank than theirs:

| Rule | Where |
|---|---|
| Nobody acts on the space owner | kick, ban, another member's nickname, voice moderation |
| The owner's roles are open to every `MANAGE_ROLES` holder | `PATCH /members/:uid` (roles), `POST`/`DELETE /members/:uid/roles`: no rank check on the owner as a target, the "Role position" row below still applies to each role |
| Own roles: the owner only | anyone else changing their own roles gets `400 cannot_change_own_roles` |
| The owner and instance admins (`isAdmin`) are exempt | everything below |
| Actor's rank > target's rank | kick (`DELETE /members/:uid`, not leaving), ban, `PATCH /members/:uid` (roles, and another member's nickname), `POST`/`DELETE /members/:uid/roles`, WS `voice_space_mute`, `voice_space_deafen`, `voice_move`, `voice_disconnect` |
| Role position < actor's rank | assigning or removing that role (each role a `PATCH /members/:uid` adds or removes), editing or deleting it, moving it or moving another role to that position, creating a role (new roles start at 1), writing or deleting a channel or category override on that role (`PUT`/`DELETE /channels/:id/overrides`, `/categories/:id/overrides`; @everyone is position 0) |
| Actor's rank > target's rank | writing or deleting a channel or category override on another member (an override on oneself is not moderation) |

`ADMINISTRATOR` does not exempt: a role with it still sits at its position.

**The owner's roles.** The owner holds every permission whatever their roles
(Step 1 of the resolution), so a role on the owner only names and colours
them: it puts them in that role's member list group when the owner display
does not list them apart, colours their name, and makes role mentions reach
them. That is why the owner may set their own roles, and why any
`MANAGE_ROLES` holder may give or take the owner's roles below their own rank
(`canEditRolesOf` in `packages/shared/src/permissions.ts`), when nobody else
may touch the owner. The held-bits rule still applies to the actor. The
client offers the member role editor on these terms (`viewerCanEditMemberRoles`).
The owner's own rank stays above every role: `getHierarchyStanding` answers
`isOwner`, which every comparison checks first.
Acting on oneself is not moderation (leaving, moving oneself between
channels). Unban has no target rank and needs only `BAN_MEMBERS`.

A refusal is `403` with `ErrorCode` `role_hierarchy`; the WebSocket handlers
send `{ type: 'error', code: 'role_hierarchy' }`.

The rule is `canActOnMember` / `canManageRoleAt` / `topRolePosition` in
`packages/shared/src/permissions.ts`, used by both sides. The server reads the
facts in `utils/roleHierarchy.ts` (`getHierarchyStanding`); ids are ids on the
space's own instance, so a moderator whose home is another instance is ranked
as their local replicated user there. The client reads them in
`web/src/utils/roleHierarchy.ts` from the loaded member list, finding the
viewer through `getMyUserIdForOrigin` of the space's origin. When the space is
not the loaded one or a member row is missing, the client leaves the control
offered and the server decides. The same holds when the space's roles do not
have distinct positions from 1 up (`spaceRanksRoles`, the `canReorderRoles`
test): that is an instance from before the hierarchy, which keeps every role
at 0 and enforces no ranks, so every surface behaves there as it did before.

**Positions.** `db/rolePositions.ts` keeps them distinct.
`normalizeRolePositions` orders a space's roles by position descending, then
`created_at`, then rowid, and writes n..1 (and 0 for @everyone). It runs on
every boot (`normalizeAllRolePositions`, a no-op once applied), after a role is
created (inserted at 0, so it lands at 1 and the others move up) and after a
role is deleted. `PATCH /roles/:rid { position }` moves the role to that
position and renumbers the rest (`moveRoleToPosition`). Databases from before
this rule had every role at 0; the boot pass turns the order the role list
already showed (oldest role first) into positions.

**Setting the order.** The role list in Space Settings > Roles
(`spaceSettingsPanels/RoleOrderList.tsx`) shows the roles in rank order, most
senior first, @everyone last, and says that a role ranks above the ones below
it. The order is the hierarchy, so this list is where the owner sets it:
- Desktop: the row of each role the viewer may move is what a drag picks up
  (grab it anywhere: the name, the colour dot, the handle). The handle is a
  focusable button, and the up and down arrow keys move the role one place.
  Up and down buttons appear on hover or focus, so a move never needs a drag.
  Drag, keys and buttons all go through the same move. Chrome starts no drag
  of an ancestor from inside a button, so the row's name button and handle
  are draggable themselves and their dragstart reaches the row.
- Phone (the same panel in the fullscreen settings modal): the up and down
  buttons are always shown at 40 px, and there is no handle.
- A role at or above the viewer's top role shows a lock instead of controls.
  The owner and instance admins move any role; @everyone never moves.

The move rule is `canMoveRole` in `web/src/utils/roleOrder.ts`: the role and
the position it moves to must both pass `canManageRoleAt`, the check the
server makes on `PATCH /roles/:rid` for a move. A move names the role shown
in the place it moves to as its anchor (`roleMoveRequest`): `{ above: id }`
when it moves up, `{ below: id }` when it moves down, and the server puts it
directly next to that role in the order it holds then (`positionNextTo`,
then `moveRoleToPosition`). So a move made from a list that is out of date
(a refresh built before the viewer's last move, another member's move) still
does what the list showed, and the same move sent twice moves once. The
request also carries `position`, the anchor's position, for 1.7.x servers,
which read only that; a server that reads the anchor ignores it. 1.7.x
clients send `position` alone, which still moves the role to that position.
It shows at once (`moveRoleInRankOrder`
renumbers n..1 as `moveRoleToPosition` does), goes to the space's own
instance through `getApiForOrigin(space._instanceOrigin)`, and is put back
if refused, with the server's reason (`describeError`) right under the role
that moved back, scrolled into view. The viewer is ranked
by their id on the space's instance (`myStandingIn`). The server tells every
member with `space_access_changed` after the move (websocket.md), and their
client refreshes the space quietly, so other open role lists show the new
order. When the
roles do not have distinct positions from 1 up (`canReorderRoles`), the list
offers no controls. That is an instance from before the hierarchy, which
stores every role at 0 and would apply a position as given.

Covered by `routes/roleHierarchy.test.ts`, `routes/heldPermissions.test.ts`,
`routes/lowerRoleHeldAbove.test.ts`, `routes/permissionEditConflicts.test.ts`,
`utils/roleRules.test.ts` (the shared rules), `ws/voiceModerationHierarchy.test.ts`,
`voiceMenuItems.test.ts`, `spaceSettingsPanels/roleHierarchyGating.test.tsx`,
`ui/PermissionsEditor.hierarchy.test.tsx`, `utils/roleOrder.test.ts`,
`spaceSettingsPanels/RolesPanel.reorder.test.tsx` (drag included),
`routes/permissionBits.validation.test.ts`, `db/permissionStrings.test.ts`,
`modals/entityPrivacy.test.tsx`, `utils/overrideBits.test.ts`,
`utils/memberGroups.test.ts` and `hooks/useWebSocket.spaceAccess.test.ts`.

## Held-bits rule

The hierarchy decides which roles and members a `MANAGE_ROLES` holder may
touch. The held-bits rule decides which permission bits they may switch
there: only bits they hold in the space themselves. "Held" is the actor's
space-level `computePermissions`; the owner, instance admins and
`ADMINISTRATOR` holders hold every bit. A channel override that grants the
actor a bit does not count.

| Route | Rule | Refusal (`403`) |
|---|---|---|
| `POST /spaces/:id/roles` | every bit in `permissions` must be held; without `permissions` the new role gets `DEFAULT_EVERYONE_PERMISSIONS` limited to the held bits | `cannot_grant_unowned_permissions` |
| `PATCH /spaces/:id/roles/:rid { permissions }` | compared with the stored value: an unheld bit may not be switched on or off; unheld bits already on the role stay while the actor edits the rest | on: `cannot_grant_unowned_permissions`, off: `cannot_change_unowned_permissions` |
| `DELETE /spaces/:id/roles/:rid` | deleting is the same change as a `PATCH` to no bits, so each bit of the role must be held | `cannot_change_unowned_permissions` |
| `PATCH /spaces/:id/members/:uid`, `POST /spaces/:id/members/:uid/roles` | giving a member a role gives them its bits, so every bit of each role the request adds must be held; a role the member already has may stay | `cannot_grant_unowned_permissions` |
| `PUT /channels/:id/overrides`, `PUT /categories/:id/overrides` | compared with the stored override: a newly allowed or newly denied unheld bit is refused, and so is clearing one from allow or deny; unheld bits already set stay while the actor edits the rest | allow: `cannot_grant_unowned_permissions`, deny: `cannot_deny_unowned_permissions`, clear: `cannot_change_unowned_permissions` |
| `DELETE /channels/:id/overrides/...`, `DELETE /categories/:id/overrides/...` | a delete clears every bit the override sets, so each must be held | `cannot_change_unowned_permissions` |

The hierarchy check runs first, so a role at or above the actor's top role
answers `role_hierarchy`. Taking a role away from a member
(`PATCH /members/:uid`, `DELETE /members/:uid/roles/:rid`) is governed by the
hierarchy alone: the member ranks below the actor, and taking their role only
lowers what that one member can do. Deleting the role switches every one of
its bits off, so it needs them all held, as a `PATCH` clearing them would. A
bit no `PermissionBits` entry defines counts as
unheld for everyone but a holder of every permission, so a stray bit in an old
row never blocks the owner.

Why a delete is refused: `DELETE` is the same change as a `PUT` with no bits.
If it were allowed, deleting and re-creating an override would clear any
unheld bit the `PUT` rule protects. The cost is that a moderator cannot remove
an override the owner set with a bit the moderator lacks; the owner, an
instance admin or an `ADMINISTRATOR` holder can.

The rule is `roleBitsChangeRefusal` / `overrideChangeRefusal` in
`packages/shared/src/permissions.ts`, used by the routes and by the client.
The client reads "held" from `spacePermissions` (the `myPermissions` the
space's own instance computed for the viewer's id there) through
`useViewerHeldPermissions` in `web/src/utils/roleHierarchy.ts`. When that is
not loaded, nothing is locked and the server decides.

### What changes for an existing space

**Owners need to check one thing after the update.** Open Space Settings >
Roles in each space and check the order. The first boot ranks the roles in
the order they were created, oldest highest, not by importance. A role
created after a moderator role now ranks below it, so holders of that
moderator role can kick, ban and voice-moderate its members (non-owner
`ADMINISTRATOR` holders included), take the role from them and move it.
Drag the roles, or use the up and down buttons, until the most senior role is
at the top.

When an instance updates to this version:

1. **Roles are renumbered once, at the first boot.** Before, every role sat at
   position 0. The boot pass gives @everyone 0 and the other roles n..1 in the
   order the role list showed them, oldest role highest. The owner can change
   the order in Space Settings > Roles. Where a member's top role decides
   something (the member list group and the name colour), a member with
   several roles may now be shown under a different one. The owner's name
   takes the colour of their top role when they have one, rose otherwise
   (`memberNameColor` in `web/src/utils/memberGroups.ts`).
2. **Moderation needs a higher rank.** Kick, ban, space mute, space deafen,
   move and disconnect are refused against a member whose top role is at or
   above the actor's, including a member with the same top role. Members with
   no role can still be targeted by anyone with a role. A member whose
   moderation permission comes only from @everyone (no role) can no longer
   use it on anyone.
3. **Managing roles needs a higher rank.** A `MANAGE_ROLES` holder can no
   longer assign or remove roles at or above their own top role, change the
   roles of a member at or above them, edit, delete or move roles at or above
   their own top role, or create a role when their top role is the lowest one
   (position 1) or they have none. Editing @everyone needs a role. The same
   rank applies to channel and category overrides: an override on a role at
   or above their own, or on a member ranked at or above them, can no longer
   be written or deleted, and an override on @everyone (which includes the
   Private switch) needs a role.
4. **`ADMINISTRATOR` does not exempt from the hierarchy.** A non-owner
   `ADMINISTRATOR` holder is ranked by their roles like anyone else, and a
   moderator ranked above an `ADMINISTRATOR` role can act on it and its
   members. `ADMINISTRATOR` holders still hold every bit for the held-bits
   rule.
5. **Only held bits can be switched on roles.** Before, a `MANAGE_ROLES`
   holder could put any bit on any role, including `ADMINISTRATOR` on their
   own role or on @everyone. Now they can only switch bits they hold, and new
   roles they create start with the @everyone defaults they hold. Copying or
   deleting a role that carries a bit they lack is refused, and so is giving
   such a role to a member, even when it ranks below them (for example an
   `ADMINISTRATOR` role the owner created after the moderator role). They
   can still take it away from a member ranked below them.
6. **Overrides: editing got looser, deleting got stricter.** Before, a `PUT`
   was refused when the override contained any unheld bit at all, so a
   moderator could not re-save an override the owner had set with such a bit;
   a `DELETE` was not checked. Now a `PUT` keeps the unheld bits and lets the
   moderator edit the rest, and a `DELETE` of an override that sets an unheld
   bit is refused. The Private switch in channel and category settings
   changes only the View Channels bit of the @everyone override
   (`useEntityOverrides().setBits`, `withOverrideBits`): the row keeps every
   other bit and is removed only when nothing is left on it. So the switch
   needs View Channels held and a role (the hierarchy on @everyone), not
   every bit the stored @everyone override sets.
7. **Unchanged:** the owner and instance admins, unban, leaving a space, and
   anything a member does to themselves.

---

## Lower roles held by senior members

The role hierarchy decides who may **change** a role, not who the change
reaches. A role ranked below the actor may be edited, have its overrides
written or removed, and be deleted, even when members ranked at or above the
actor also hold it; those members gain or lose what the role grants like
anyone else holding it. This is Discord's rule. Switching a bit off a lower
role that a senior member also holds is allowed.

What still protects senior members:

| Rule | Effect |
|---|---|
| Hierarchy on the member | Acting on the senior member themselves (kick, ban, voice moderation, giving or taking their roles, an override on them) needs a higher rank |
| Hierarchy on the role | Their own higher roles cannot be edited, moved, deleted or given an override |
| Held-bits rule | Only bits the actor holds can be switched on a lower role, in either direction, and deleting it needs all of its bits held |

So a senior member can lose a bit through a lower role only when the actor
holds that bit too. A member who wants a bit kept regardless of lower roles
gets it from a role at their own rank. Neither the server nor the client looks
at who holds a role: `PATCH`/`DELETE /roles/:rid` and the override routes check
the role's position and the bits, and the role editor (`RolesPanel.tsx`,
`MemberRolesModal.tsx`) offers every held toggle of a role below the viewer.
The member role editor says "Permission changes apply to every member with
this role." Covered by `routes/lowerRoleHeldAbove.test.ts` and
`spaceSettingsPanels/RolesPanel.concurrentEdit.test.tsx`.

---

## Concurrent edits

Role permissions and channel and category overrides are saved as whole
values: a role's `permissions`, an override's `allow` and `deny`. Two editors
saving the same value from the same copy would otherwise drop each other's
bits (#365). Each write therefore names the version of the value its edit
started from, and the server refuses it with `409` when the stored value has
another version by then.

**The version** is derived from the value, in `packages/shared/src/permissions.ts`:

| Function | Value | Wire field |
|---|---|---|
| `rolePermissionsVersion(permissions)` | a role's permissions | `permissionsVersion` on `PATCH /spaces/:id/roles/:rid` |
| `overrideVersion(row)` | one target's override (`allow` and `deny`) | `version` on `PUT /channels/:id/overrides`, `PUT /categories/:id/overrides`; `?version=` on their `DELETE` |
| `NO_OVERRIDE_VERSION` (`"none"`) | a target with no override row | as above, for a row the editor creates |

Each is FNV-1a (64 bits, 16 hex digits) of the canonical value
(`canonicalPermissionString`), so both sides compute the same version, and
the value is read the way every permission check reads it. A content version
needs no stored column and no migration. Equal bits always give the same
version: a value that changed and changed back is the value the editor
loaded, so accepting the write loses nothing. A revision counter would also
restart when an override is deleted and created again. The override list
(`GET .../overrides`) carries each row's `version`, and an override `PUT`
answers the version it wrote.

**Scope** is one value: one role's permissions, or one target's override. Two
admins editing different targets of the same channel do not conflict. A
role's name, colour and position are single values that a save replaces
as a whole, so they are not versioned.

**Refusals.** A stale override write answers `409 overrides_conflict`, a stale
role write `409 role_permissions_conflict`, and the role `PATCH` then changes
nothing, not even a name sent with it. A version that is not a non-empty
string answers `400 validation_failed`. A delete of an override that is
already gone succeeds. The check runs after the hierarchy check and before
the held-bits rule, so a stale editor is told the value changed rather than
refused for a bit someone else set meanwhile. The read, the check and the
write run with no `await` between them on the synchronous better-sqlite3
connection, so nothing else can write in between.

**Older clients.** A write without a version (1.9.x and older clients, and
API callers that do not send one) is not compared and replaces the value as
before. Refusing it would break every released client against a newer
instance. Only clients that send a version are protected, which includes
every client from this release on, and federated clients reach the space's
own instance directly (client-federation.md), so the instance's version decides.

**Client.** Each editor keeps the value its edit started from:

| Surface | Base | On a conflict |
|---|---|---|
| Channel and category overrides (`ui/PermissionsEditor.tsx`) | each staged row keeps the version of the saved row it started from (the `"none"` version for a new target; a removed row keeps it if added back), taken when the row is first staged, so a later read of the list does not change it | the `overrides_conflict` text is shown ahead of any other refusal, the staged edit is dropped, and the dialog lists the overrides again (`onSaved`) |
| The Private switch (`useEntityOverrides().setBits`) | the @everyone row as the dialog's list holds it | the switch shows the refusal; the list is read again |
| Role editor (`spaceSettingsPanels/RolesPanel.tsx`) | the permissions the draft was made from; with no local edit the base follows the role, so a change saved elsewhere shows up instead of reading as the viewer's own edit | the space detail is reloaded, the draft and base become the stored permissions, and `role_permissions_conflict` is shown |
| Member role editor (`modals/MemberRolesModal.tsx`) | each role's draft keeps the permissions it was made from; switching a bit back drops the draft | that role's draft is dropped (others stay), the space detail is reloaded, and the text is shown |

The words ("Someone else changed these permissions. Review them and save
again.") come from `describeError` and the `errors` catalogs
(localization.md). Covered by `routes/permissionEditConflicts.test.ts`,
`ui/PermissionsEditor.concurrentEdit.test.tsx`, `modals/entityPrivacy.test.tsx`,
`spaceSettingsPanels/RolesPanel.concurrentEdit.test.tsx` and
`modals/MemberRolesModal.test.tsx`.

---

## Helper Functions

| Function | Purpose |
|----------|---------|
| `hasPermissionBit(perms, bit)` | Check if bit is set; true if ADMINISTRATOR |
| `permissionsToString(perms)` | Bigint → decimal string for JSON |
| `stringToPermissions(str)` | Decimal string → bigint (supports legacy JSON array format) |
| `computePermissions(userId, spaceId, channelId?)` | Full resolution algorithm |
| `hasPermission(userId, spaceId, permission, channelId?)` | Boolean wrapper |
| `getMember/isMember/isSpaceOwner` | Membership checks |
| `isDmMember/isBanned` | DM/ban checks |
| `getChannelSpaceId(channelId)` | Resolve channel's space |
| `isReplyTargetInChannel(channelId, replyToId)` | Create-time reply-target check (`routes/messages.ts`) |
| `fetchReplyToMessages(channelId, rows)` | Channel-scoped reply hydration (`routes/messages.ts`) |

---

## Client gating

The client hides or disables a control when the user lacks the permission for
it. It must read that permission at the **same scope the server route checks**,
or the two disagree: a channel override that grants a bit leaves the control
hidden although the server would allow the action, and one that denies it shows
a control that fails with `missing_permission`.

The rule follows from the `hasPermission` call in the route:

| Server check | Client reads |
|---|---|
| `hasPermission(userId, spaceId, bit, channelId)` | `channelPermissions.get(channelId)` (the channel's `myPermissions`, overrides applied) |
| `hasPermission(userId, spaceId, bit)` | `spacePermissions.get(spaceId)` |

The scope belongs to the action, not the bit. `MANAGE_CHANNELS` is space-wide
for creating a channel, reordering the layout and managing categories, and
channel-scoped for editing or deleting one channel. The current split:

| Scope | Actions |
|---|---|
| Channel | view, send, attach, react, read history, manage messages, mention everyone, poke (VIEW_CHANNEL and SEND_MESSAGES); connect, speak, stream; edit or delete the channel (`MANAGE_CHANNELS`); mute, deafen, move, disconnect a voice user (checked on the channel the target is in) |
| Space | create a channel; reorder channels and categories; create, rename or delete a category; read or write any channel or category override (`MANAGE_ROLES`); invites, kick, ban, space settings |

Member and role actions also follow the role hierarchy and the held-bits
rule (above). Every gated surface:

| Surface | File | Gating |
|---|---|---|
| Members list: kick and ban | `spaceSettingsPanels/MembersPanel.tsx` | hidden for members ranked at or above the viewer |
| Member list owner heading: edit owner title | `layout/OwnerTitleHeading.tsx` | the signed-in user's row on the space's instance is the owner (no role or bit grants it, `MANAGE_SPACE` included), and that instance sends `ownerTitle` (`hostKeepsOwnerTitle`); desktop member list and phone members screen |
| Member list right-click menu | `layout/memberMenu/useMemberContextMenu.tsx` | Change nickname: always for oneself; for another member with MANAGE_SPACE when they are not the owner and rank below the viewer. Roles submenu: `viewerCanEditMemberRoles`, listing the roles below the viewer's top role. Kick and Ban: KICK_MEMBERS / BAN_MEMBERS, not oneself or the owner, member ranked below the viewer |
| Members list: role checkboxes | `spaceSettingsPanels/MembersPanel.tsx` | roles at or above the viewer's top role disabled (`settings.members.rolesAboveYou`); a role the member does not have yet and that carries a bit the viewer does not hold disabled (`settings.members.rolesUnheld`); each reason shown under the list with a lock, and as the row's title; the editor does not open for members ranked at or above the viewer |
| Profile card: Edit Roles | `ui/UserProfilePopout.tsx` | desktop only; offered for a member of the loaded space when `viewerCanEditMemberRoles` holds: the viewer holds MANAGE_ROLES, some role other than @everyone ranks below the viewer, and the member is the owner, or the viewer themselves when they own the space (by their id on the space's instance), or anyone else ranked below the viewer; opens the member role editor |
| Member role editor: role checkboxes | `modals/MemberRolesModal.tsx` | the Members list rule: roles at or above the viewer's top role disabled (`settings.members.rolesAboveYou`); a role the member does not have yet and that carries a bit the viewer does not hold disabled (`settings.members.rolesUnheld`); each reason shown under the list with a lock, and as the checkbox's title |
| Member role editor: permissions | `modals/MemberRolesModal.tsx` | the Role editor rule: a role at or above the viewer's top role is read-only with the `roles.aboveYou` note; a toggle for a bit the viewer does not hold is locked in both directions, shows its state and a lock, and the `roles.unheldLocked` note says why |
| Role list: Owner entry | `spaceSettingsPanels/OwnerDisplayPanel.tsx` via `RolesPanel.tsx` | shown when the space's instance sends `ownerDisplay` (`hostKeepsOwnerDisplay`); the editor is read-only with the `roles.owner.ownerOnly` note unless the viewer's row on the space's instance is the owner (no role or bit grants it) |
| Role editor: mentionable switch | `spaceSettingsPanels/RolesPanel.tsx` | shown when the role carries `mentionable` (its instance keeps the setting), never on @everyone; read-only with the rest of the role for a role at or above the viewer's top role |
| Composer mention picker: groups | `chat/useMentionComposer.ts`, `chat/roleMentionCandidates.ts` | roles marked mentionable, or every role with MENTION_EVERYONE in the channel (`channelPermissions`); the owner group the same way by its `mentionable`, only when the instance sends `ownerDisplay` |
| Role list: reorder | `spaceSettingsPanels/RoleOrderList.tsx` | lock instead of controls on roles at or above the viewer's top role |
| Role list: Create Role | `spaceSettingsPanels/RolesPanel.tsx` | disabled unless the viewer ranks above position 1 |
| Role editor: whole role | `spaceSettingsPanels/RolesPanel.tsx` | read-only with the `roles.aboveYou` note for a role at or above the viewer's top role; no Delete |
| Role editor: permission toggles | `spaceSettingsPanels/RolesPanel.tsx` | a toggle for a bit the viewer does not hold is locked in both directions, shows its state and a lock, and the `roles.unheldLocked` note says why |
| Role editor: Copy Role | `spaceSettingsPanels/RolesPanel.tsx` | disabled when the viewer cannot create a role at 1, or the role carries a bit the viewer does not hold (`roles.copyUnheld`) |
| Role editor: Delete Role | `spaceSettingsPanels/RolesPanel.tsx` | not offered for a role at or above the viewer's top role; disabled when the role carries a bit the viewer does not hold (`roles.copyDeleteUnheld`) |
| Channel and category overrides: higher targets | `ui/OverrideEntry.tsx` via `ui/PermissionsEditor.tsx` | an override on a role at or above the viewer's top role, or on a member ranked at or above the viewer, is read-only with no remove (`permissions.aboveYouRole` / `aboveYouMember`); such roles and members are left out of Add Role and Add Member |
| Channel and category overrides: toggles | `ui/OverrideEntry.tsx` via `ui/PermissionsEditor.tsx` | a tri-state toggle for a bit the viewer does not hold is locked, shows its state and a lock, and the `permissions.unheldLocked` note says why |
| Channel and category overrides: remove | `ui/OverrideEntry.tsx` via `ui/PermissionsEditor.tsx` | disabled for a saved override that sets a bit the viewer does not hold (`permissions.removeUnheld`); a row added in the same edit can always be dropped |
| Voice user menu: mute, deafen, move, disconnect | `voice/voiceMenuItems.tsx` | no moderation items for members ranked at or above the viewer |
| Message author right-click: Mention, Poke | `chat/useAuthorMenu.ts` via `chat/Message.tsx` | both only for someone else's sent message where the viewer can write: SEND_MESSAGES (`channelPermissions`) in a space channel, a DM whose partner still has an account. Mention: only when the author is one of the channel's people (`utils/channelUser`). Poke: space channels only, where the space's instance offered pokes in its `ready`; the server also needs the target to be a member with VIEW_CHANNEL (websocket.md, "Channel pokes"). With neither, the right click opens the message menu |
| Voice drag-to-move | `hooks/useDragManager.ts` via `layout/ChannelSidebar.tsx` | not draggable for members ranked at or above the viewer |

The helpers in `web/src/utils/roleHierarchy.ts` are the surface every role
and permission editor gates with: `myUserIdInSpace`, `myStandingIn`,
`viewerCanActOn`, `viewerCanManageRoleAt`, `viewerCanActOnUserInSpace`,
`useViewerHeldPermissions` / `viewerHeldPermissions`, `viewerCanSwitchBit`,
`unswitchableBits`, `viewerCanCreateRoleWith`, `viewerCanRemoveOverride` and
`viewerCanEditMemberRoles`.
Each compares with the viewer's id and permissions on the space's own
instance, never the home id.

A control that needs two permissions at different scopes checks each at its own.
Channel settings is the example: the delete button reads the channel's
`MANAGE_CHANNELS`, and the privacy row, which reads and writes the @everyone
override, is shown only with space-wide `MANAGE_ROLES`.

Covered by `ChannelSettingsModal.test.tsx` and `voiceMenuItems.test.ts`, which
grant a bit only through the channel map and deny it only there, and assert the
control follows the channel.

---

## Who receives role and override data

A client is never sent more of a space's role or override data than it reads.
The web client takes its own permissions from the server: the space's
`myPermissions` and each channel's `myPermissions`, computed for the viewer
with every role and override applied. It reads a role's `permissions` and the
override rows only in the role editor, the member role editor and the channel
and category Permissions tabs, and every one of those needs `MANAGE_ROLES`
(see "Client gating"). So:

| Viewer | Roles | Member rows' roles | Override rows | Own permissions |
|---|---|---|---|---|
| Not a member (explore, invite preview, directory, join previews) | none | none | none | none |
| Member without `MANAGE_ROLES` (a `MANAGE_CHANNELS` holder and a member whose role has overrides included) | every role: `id`, `spaceId`, `name`, `color`, `position`, `isEveryone`, `createdAt`; no `permissions` field | display fields only | refused (`403 missing_permission`) | `myPermissions` on the space and on each channel it can see. `isPrivate` comes on channels and categories in `GET /api/spaces/:id`, on channels only in `ready`, and on neither in the `public-join` answer and `join_request_accepted` |
| Member who holds `MANAGE_ROLES` in the space (the owner, instance admins and `ADMINISTRATOR` holders hold it) | every role with its display fields and `permissions` | display fields only | `GET /channels/:id/overrides`, `GET /categories/:id/overrides` | the same |

`MANAGE_ROLES` counts at space level only: a member whose role is allowed it
by an override on one channel holds it on that channel (it shows in that
channel's `myPermissions`) but gets no role bits, and that channel's override
rows are refused to them for reading, `PUT` and `DELETE` alike.

Member rows list a member's roles to name, colour, group and rank them, so they
never carry bits; a manager reads the bits from the space's role list.

The rule is one module, `server/src/utils/permissionDataView.ts`:
`viewerReadsPermissionData(spacePermissions)` decides it,
`rolesForViewer` shapes a space's role list for the viewer, `roleView` one
role, `memberRolesView` a member row's roles. Every send site goes through it:

| Send site | Audience | Shaped by |
|---|---|---|
| WS `ready` (`buildReadyPayload`), each space's `roles` and `members[].roles` | the connecting user | `rolesForViewer` with the user's space permissions, `memberRolesView` |
| `GET /api/spaces/:id` | members (`403 not_space_member` otherwise) | the same |
| `POST /api/spaces/:id/public-join` answer and WS `join_request_accepted` (`buildFullSpace` in `routes/explore.ts`) | the member who just joined | the same, for that member |
| `GET /api/spaces/:id/members`, `PATCH /api/spaces/:id/members/:uid` answer | members, a role manager | `memberRolesView` |
| `POST /api/spaces/:id/roles`, `PATCH /api/spaces/:id/roles/:rid` answers | the actor | `roleView`, with the actor's permissions after the change (an actor who switched off their own `MANAGE_ROLES` gets no bits back) |
| `GET /channels/:id/overrides`, `GET /categories/:id/overrides` | managers | refused unless `viewerReadsPermissionData` |
| `member_joined` | the space | a new member has no roles: `roles: []` |
| `member_updated` | the space | `memberRolesView`, the same row the `PATCH /members/:uid` answer carries |
| `space_access_changed` | the space; after an instance admin change, that user alone | carries only `spaceId` |
| `GET /api/spaces/explore`, `GET /api/spaces/invite/:code/preview`, `GET /api/directory/spaces` | anyone | carry no role or override data |

**When a member's permissions change.** Three kinds of change move
`MANAGE_ROLES`, and each is followed by `space_access_changed` (websocket.md):

- a role write or member role write: sent to the space;
- an ownership transfer (`PATCH /api/spaces/:id/transfer-ownership`): sent to
  the space, after `space_updated`, with the former and the new owner as the
  members whose own permissions changed;
- an instance admin promoting or demoting a user
  (`PATCH /api/admin/users/:id/role`), when the flag changes: sent to that
  user alone, one event for each space they belong to on this instance
  (`ConnectionManager.announceUserAccessChange`), since no other member's
  permissions changed.

The client refetches `GET /api/spaces/:id`, which is shaped for what the
member holds now. A member who gains `MANAGE_ROLES` gets the bits on that
refetch; a member who loses it gets the list without them, which replaces the
one in the store. A `ready` is shaped the same way at every connect.

**Federation.** A user whose home is another instance connects to the space's
instance directly and is a member there under their local replicated id, so
the same rule applies to them with that id. No server-to-server route serves
role or override data.

**Mixed versions.** The web client has read the space's role list only from
`GET /api/spaces/:id`, which already left the bits out for members without
`MANAGE_ROLES`, and it ignores the `roles` in `ready`, `public-join` and
`join_request_accepted`. So an older client on this server and this client on
an older server (which sends the bits to everyone) behave as before.

Covered by `ws/readyPayload.roleScope.test.ts`, `routes/rolePayloadScope.test.ts`
(both on `testing/rolePayloadFixture.ts`) and the web
`stores/spaceStore.reducedRoles.test.ts`.

---

## Broadcast audience

Space membership and channel access are not the same thing, so the two
`ConnectionManager` fan-out helpers are not interchangeable:

| Helper | Recipients | Carries |
|--------|-----------|---------|
| `sendToSpace(spaceId, event)` | every member of the space | space-level facts: `space_updated`, `member_joined`, `member_left`, `category_created` / `category_updated` / `category_deleted`, voice presence |
| `sendToChannel(spaceId, channelId, event)` | members whose `computePermissions` grants `VIEW_CHANNEL` on that channel | anything scoped to one channel: `message_created`, `message_updated`, `message_deleted`, `typing`, `reaction_added`, `reaction_removed`, `embeds_resolved`, `channel_poke` |

Anything naming a channel or carrying its content goes through `sendToChannel`.
A message edit ships the full `MessageWithUser` (content, author, attachments), a
delete names the channel it happened in, and both must land only where the
original `message_created` did. REST and WebSocket are two entry points to the
same event, so they use the same helper: `PATCH /api/messages/:id` and
`DELETE /api/messages/:id` mirror the `message_edit` and `message_delete`
WebSocket handlers.

The choice does not go the other way. A space-level event pushed through
`sendToChannel` would be withheld from members who lack `VIEW_CHANNEL` on
whichever channel was named, so member lists and the category tree would drift
out of sync for exactly those members. Space furniture stays on `sendToSpace`.

Covered by `packages/server/src/routes/messages.broadcastAudience.test.ts`,
which drives the real `ConnectionManager` and asserts both directions: a member
denied `VIEW_CHANNEL` receives neither event, while readers of the channel and
the space-wide `category_created` are unaffected.

---

## Mass mentions

Four tokens address a group rather than one user. `@everyone` and `@here`
always need MENTION_EVERYONE (bit 15); a role token needs it unless the role
is marked mentionable:

| Token | Reaches | Needs MENTION_EVERYONE |
|---|---|---|
| `@everyone` | every member who can see the channel | always |
| `@here` | the same members as `@everyone`. Backspace has no "online only" audience when it decides an alert; each member's own settings decide | always |
| `<@&roleId>` | every member holding that role in the channel's space | unless the role is mentionable (`roles.mentionable`) |
| `<@&owner>` | the space's owner (`OWNER_MENTION_ID`), shown as the owner group's name | unless the owner made the owner group mentionable (`spaces.owner_mentionable`, spaces.md "Owner display") |

**Mentionable roles.** A role's `mentionable` switch (role editor, "Allow
anyone to @mention this role"; `POST`/`PATCH /roles` `mentionable`) opens its
mention to every member who can send in the channel. Without it only
MENTION_EVERYONE holders may mention it, as before the switch. @everyone
cannot be marked mentionable (`400 everyone_role_not_mentionable`): it is
mentioned by keyword. The owner group has the same switch in the owner
display. `requiresMentionEveryone` in `shared/src/mentions.ts` is the rule;
the server feeds it `freelyMentionableIds(spaceId)` (`utils/massMentionGate.ts`:
the space's mentionable roles, and `owner` when the owner group is), so a
role of another space or an unknown id still needs the bit. Switching a role
back off does not touch stored messages, and an edit may keep the mention.

**The owner group token.** `owner` is reserved: role ids are numeric
snowflakes, so no role can have it. The token takes the role path
everywhere: the scan, the stamp (`mentionRoleIds` holds `owner`), the
`suppressRoles` switch. A reader who owns the space counts as holding it
(`ownsSpace` in `notificationFilters.ts`, `selectOwnsChannelSpace`). A client
from before the token shows it as an unknown role and does not alert on it.

A token inside inline code or a fenced block is text. `@everyone` and `@here`
count only on their own: not inside a word or an address (`a@everyone`), not
after another `@`, not followed by a word character or `-`
(`@everyone-else`). The one scan is `splitMentions` in
`packages/shared/src/mentions.ts`; the server gate, the server's stamp, the
renderer, the reply preview, the composer, the highlight and the alert rule
all read tokens through it.

**Sending.** The permission is checked at channel scope
(`hasPermission(userId, spaceId, MENTION_EVERYONE, channelId)`), so channel and
category overrides apply. A message with a mass mention from an author without
it is refused, not sent as plain text: `POST /api/channels/:id/messages`
answers `403 missing_permission` with `details.permission` =
`MENTION_EVERYONE`, the WebSocket `message_create` sends an `error` with the
same code and details, and nothing is stored. The web client keeps the draft
and shows the reason. An edit (`PATCH /api/messages/:id`, WS `message_edit`)
is refused the same way only when it adds a mass mention the stored message
did not have (`addsMassMention`): keeping the ones it already has needs no
permission, so a member who lost the bit, or wrote `@everyone` before the
permission existed, can still fix the rest of the text. Edits never alert.
DMs have no roles and no settings to suppress; their tokens are not checked
and change nothing, since every DM message alerts anyway.

**The stamp.** Every channel message the server sends (`buildMessageWithUser`,
the WebSocket `getMessageWithUser`) carries `mentionEveryone` and
`mentionRoleIds` (`storedMassMentionFields`), read from the stored content. Since
the server stores a new mass mention only from an author with the
permission, the stamp says the space allowed it. A system message (a poke)
is stamped empty whatever its content holds: it records names members chose,
and a nickname of `@everyone` is not a mention. Clients alert on mass
mentions from the stamp alone, never from the text (sounds.md, "Which
messages alert"). Messages stored before this version are stamped from their
text too; that matters only for the highlight, since only `message_created`
alerts.

**Federation.** A space lives on one instance, and a member from another
instance reads its channels from that instance directly with their
replicated id there (client-federation.md). The permission is resolved there
for that id, and the stamp comes from there. Role mentions are matched
against the reader's roles on that instance (`myRoleIds` on the client's
space entry, keyed by origin), never against a home id. No server-to-server
route carries channel messages, so a peer cannot add a stamp.

**Mixed versions.**

| Case | Behaviour |
|---|---|
| 1.9.x client on this server | it sends `@everyone` as before and gets the coded refusal when the author lacks the bit; it ignores the stamp and alerts only on `<@id>`, as before |
| this client on a 1.9.x server | that server sends no stamp, so its `@everyone` and role tokens render as badges but never alert; the suppress switches answer `400` there and the save shows as failed |
| this client's role editor on a 1.9.x server | the bit can be switched and is stored, and that server ignores it |

**Existing spaces.** No role gains the bit on upgrade: only the owner,
instance admins and `ADMINISTRATOR` holders can send mass mentions until the
owner grants MENTION_EVERYONE to a role. A member without it who used to type
`@everyone` as plain text now gets the refusal. New roles start from the
@everyone defaults, which do not include it. The held-bits rule applies as to
every bit: a `MANAGE_ROLES` holder can switch it only if they hold it.

**Editors.** The role editor (`utils/permissionGroups.ts`, text group), the
member role editor, and the text channel and category override editors list
it as "Mention @everyone, @here and Roles"
(`spaces:permissions.names.mentionEveryone`).

**The picker.** The composer's `@` picker lists the matching members, then
the groups the author may mention there (`filterRoleMentionCandidates` in
`chat/roleMentionCandidates.ts`): the owner group and the roles marked
mentionable, or every role when the author holds MENTION_EVERYONE in the
channel (`channelPermissions`), highest first, at most five. Choosing one
writes `<@&id> `. The owner group is offered only when the space's host keeps
the owner display, the sign that it knows the token. `@everyone` and `@here`
are typed. The composer shows a known role token as `@RoleName`, the owner
token as the owner group's name, and paints `@everyone` and `@here`, as the
sent message does.

Covered by `routes/messages.massMentions.test.ts`, `routes/spaces.ownerDisplay.test.ts`,
`chat/roleMentionCandidates.test.ts`,
`utils/notificationFilters.test.ts`, `utils/mentionTokens.test.ts`,
`chat/composerMentions.test.ts`, `chat/MassMentionBadge.test.tsx` and
`stores/spaceStore.reducedRoles.test.ts`.

---

## Reply-target confinement

A message's `replyToId` must name a message in the **same channel**, and one a
member wrote: a system row such as a poke takes no replies. Both create
paths enforce it (`POST /api/channels/:id/messages` and the WebSocket
`message_create` handler) via `isReplyTargetInChannel`, answering
`400 Invalid reply target` / a WS `error` event without inserting anything. Every
channel read path hydrates `replyTo` through `fetchReplyToMessages(channelId, rows)`,
which scopes the lookup to the channel being read, so a `replyToId` pointing
elsewhere hydrates as `replyTo: null` even for rows written before the
create-time check existed.

Same-channel is the rule rather than "the requester may read the target's
channel", and the permission model above is the reason:

- A hydrated message is fanned out by `connectionManager.sendToChannel` to an
  audience whose members hold different permissions, so at hydration time there
  is no single reader to resolve against.
- Checking the **author's** permissions at create time would not bound who reads
  the result. An author who may read a restricted channel could otherwise embed
  one of its messages as a reply preview inside a channel with a wider audience,
  and later override changes would not retract it.

Confining the target to the message's own channel needs no second permission
computation: the reply preview inherits exactly the `VIEW_CHANNEL` +
`READ_MESSAGE_HISTORY` gate that already guards the message carrying it.

The DM side has the same rule with its own pair of helpers
(`isDmReplyTargetInChannel` in `utils/dmMessageRules.ts` and
`fetchDmReplyToMessages` in `routes/dm.ts`), where
membership is binary so the two candidate predicates coincide.

Covered by `packages/server/src/routes/messages.replyAuthorization.test.ts` and
`packages/server/src/routes/dm.replyAuthorization.test.ts`.
