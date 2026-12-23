/**
 * Test worker that never reports: it spins in a tight loop, the worst case a
 * time limit has to deal with (no event loop turn, no message, no exit).
 */

for (;;) {
  // Busy on purpose.
}
