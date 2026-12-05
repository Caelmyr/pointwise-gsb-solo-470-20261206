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
