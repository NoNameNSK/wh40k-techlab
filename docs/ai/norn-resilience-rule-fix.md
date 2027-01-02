# Norn Emissary Unnatural Resilience — actual damage verification

The registered current Norn Emissary catalogue rule grants Feel No Pain
4+ against mortal wounds; it was missing from the protocol's threshold
selection. Actual exact engine damage verification used the registered
Norn Emissary and registered Canoptek Doomstalker, both seat orientations.
A legal Singular Purpose assignment and real Neurolance kill of wounded
Doomstalker triggered actual Deadly Demise D3=3, not an injected damage
packet. Off the assigned held objective the current engine had no mortal
FNP, and on the held selected objective it applied only FNP5 (baseline
remaining wounds13/14). Ordinary actual Doomsday blaster damage3 controls
were correct.

Narrow fix `5c26deb` includes the registered NORN EMISSARY + named
Unnatural Resilience threshold4 only for mortal damage, preserving the
existing strongest/minimum threshold and ordinary damage. Both seats
mortal [4,5,3] now remaining wounds15 off AND held. Ordinary damage
remains wounds13 off/14 held, Assimilator/other psychic normal wounds
unchanged and stronger FNP3 retained. All eight actual paths independently
exact replayed. Isolated full targeted76/76 and independent focused
14/14 regressions including chained Deadly Demise and damage FAQ pass.
Protocol patch SHA256 `90a722ec319596fb038bf5106b83a0bf85285ff0a57148a4d3742953b6f785ea`.
Full integrated native with prior mandatory fixes: 2372 total,2365 passed,
7 skipped,0 failed, log SHA256
`39175e7e4efbce69ca720e5d17599df0701e064d1f36ae9db80405e6b3ed155b`.
Proof `.practice-artifacts/norn-resilience-v1/`. No strategy/model activation,
no claim all faction rules checked or user database changed.
