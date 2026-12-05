# Link Swing

Run `python3 -m http.server 8000` from the checkout and open the loopback URL. Run `node --test` for the module checks.

Choose a coupler length, an assembly and a start angle, then fit the rods. Each crank button moves exactly 15 degrees. The ordinary bench permits the true zero-angle toggle on the 4.00 coupler. It refuses a move with no continuous closure. Save or keep a current record at any detent. Shift archives replay the actual sequence. Their plates remain available independently after fitting a new set of rods.

| Capability | Module | Representative check |
| --- | --- | --- |
| Original four-bar geometry and circle intersections | `src/closure.mjs` | Both joint circles hold their original radii. |
| Real open and crossed assembly branches | `src/assembly.mjs` | At input zero the two B points share x and have opposite y. |
| Continuous transmission-angle checks | `src/transfer.mjs` | Two feasible endpoints can enclose an interval with no closure. |
| Real detents and travelled input angle | `src/bench.mjs` | The 150° and 210° paths end at the same physical input pose. |
| Independent native joint and drive plates | `src/plates.mjs` | The matching final joint image can accompany two genuinely different drive plates. |
| Original shift replay and CSV | `src/archive.mjs` | A saved sequence can reopen and continue in its original assembly. |

O and C are fixed at (0,0) and (5,0). The input pin is two units from O. The coupler joins the input pin to B, which is three units from C. B lies at one of the two actual intersections. The sign of its height above the input-pin-to-C line determines the assembly branch. At a tangent there is one common position. The rack does not switch the named assembly during motion.

The transfer angle is the smaller angle between the coupler and output lines. The squared distance between the input pin and C is `29 − 20 cos(theta)`. On an interval where the two circles close, the cosine of the included angle is affine in that squared distance. The lowest acute angle can be found by comparing the absolute cosine at the endpoints and at multiples of 180° inside the interval. Checking the distance at those same angles detects any interior gap.

Both original plates are 24×8 RGBA. Coordinates are zero-based. The joint plate row 1, columns 1–7 contains Ax, Ay, Bx, By, Cx, Cy and signed B height. The drive plate row 2, columns 1–6 contains initial input, actual unwrapped input, total travelled angle, station of least transmission angle, current transmission angle and least transmission angle. The first four drive fields are whole degrees. Other numerical fields are expressed in hundredths. Decode `R*256+G−32768` and apply the field scale. Both plates include assembly and the physical detent modulo a revolution at column 2, row 6. Alpha 255 preserves true zero. Alpha 0 means the original pixel is still missing.

## Hand-off work order

The hand-off order (`src/orders.mjs`, `src/orderArchive.mjs`) passes one fitted four-bar from a real open assembly at 105° to the same physical pose at 255°. It keeps the original O(0,0) / C(5,0) frame, the input 2, coupler 4.25 and output 3 rods, and the fixed assembly branch. B is always an actual intersection of circles centred on the real A (radius 4.25) and C (radius 3), so no position is fabricated.

Two real arcs reach that one physical pose. The forward arc walks +15° ten times from 105° to 255° (150° travelled); the reverse arc walks −15° fourteen times from 105° to −105° (210° travelled), which is the identical physical input pose and the identical joint B. Each candidate is judged by walking every real angular segment: a route is only feasible when every segment closes continuously on the fixed branch and its segment minimum transmission angle is at least 28°. Final photos, nearest angles, averages or a single tail sample are never enough.

The selection policy is recorded with the order: reject any route that fails closure, reject any route whose real weakest transmission angle is under 28°, then take the feasible route with the smallest total travel, breaking a travel tie toward the larger weakest angle. On the working rods both arcs clear the floor, so the forward arc is chosen: 150° travel with the true weakest station at 180° (30.6504°). The reverse arc travels 210° with its weakest station at 0° (44.9005°); the trade-off — less crank travel against a lower minimum transmission angle — is kept on the rejected candidate for audit.

| Capability | Module | Representative check |
| --- | --- | --- |
| Two real route plans and the explainable choice | `src/orders.mjs` | Forward wins on travel; weakest stations are 180° and 0°. |
| Detent-by-detent real crank with arc, kit, branch and gap guards | `src/orders.mjs` | A reverse detent, rod swap, branch swap or gap crossing is refused. |
| Five-detent retain, reopen and finish | `src/orderArchive.mjs` | A half-walked order reopens to its exact ledger and completes the rest. |
| Order originals, headers and pair verification | `src/plates.mjs` | Same-end foreign-arc and older-edition plates are rejected. |
| True zero versus the narrow no-solution gap | `src/orders.mjs` | Toggle 4.00 closes at a real 0°; narrow 3.75 endpoints have material but the 135°→150° detent has no closure. |

Cranking is always a real detent: planning a route never writes to a ledger. After five detents the order is saved, reopened from its original JSON and replayed from the lowest point, then the remaining detents are walked. A half-finished order stays readable but cannot receive the final signature.

Order originals stay native 24×8 RGBA and keep every ordinary pixel coordinate. A header in the previously unused row 0, columns 1–7 carries shift number, edition, arc sign, start, target, planned moves and the 28° floor; the joint row-1 and drive row-2 fields are byte-identical to the ordinary plates. Each plate can be swapped in and verified alone against the live order's mechanical closure, angle order, assembly branch and progress. The two plates of one shift must additionally share one shift/edition/arc header before the pair is countersigned. A same-end plate from the other arc, or an older edition of the same arc, is rejected. An opaque alpha-255 true zero and a transparent missing pixel stay distinct: the transparent case returns a pending supplement request instead of a signature.

The ordinary 4.00 rack still reaches a genuine closed zero transmission angle at 180°, while the 3.75 rack has real material at both arc endpoints but loses closure across the 145.91°–214.09° gap (the first blocked detent is 135°→150°). The two are reproduced by separate bench routines and are never merged into one result. The ordinary bench, its original shift archive replay and its real crank controls are unchanged.
