# อาคมปะทะ (Arcana Clash): design

## Design brief
- **Promise:** You are a card mage in a duel where every enemy spell can be read, met in mid-air, and turned back.
- **Primary verb:** cast a card. **Secondary:** ward, dispel, summon a guard, reshuffle.
- **Every 5–30 s:** read the rival's revealed card, pick the element that beats it, or time a ward.
- **Across 1–5 min:** three rivals with different decks; a boon after each win; the last rival gains a second phase.
- **Lose / learn / restart:** HP reaches zero; the result screen names what beat you; one press retries that rival.
- **Better players:** hold mana for counters, clash late with the winning element, and ward inside the perfect window.
- **Non-goals:** deck building, multiplayer, story.

## Core loop contract
Player casts cards to break the rival's HP while incoming spells and limited mana create risk; a winning clash gives
a 1.5x empowered spell, score and combo; failure costs HP and combo, then an instant retry.

## Encounter plan
| Duel | Rival | Deck lesson | Pressure |
| --- | --- | --- | --- |
| 1 | อัคนี (fire) | water beats fire, one slow spell at a time | slow reactions, rare counters |
| 2 | พนาลี (nature/water) | guards and healing must be answered | summons, wards |
| 3 | ราตรี (all) | everything combined | counters often; phase two at 50% HP |

The rival reveals the card for ~0.8 s before launch, then the spell needs 1–2.6 s to cross. After 75 s both sides
regenerate mana faster so duels end.
