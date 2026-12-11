// The programs the five shared-memory labs start from. Each is small enough that
// shm-explore.ts can visit every state, and tests/concurrency-a-engine.test.ts pins the
// exact set of outcomes of every one, so a lesson can't claim a result the program lacks.

export type Preset = { id: string; label: string; source: string };

const COUNTER = `shared counter = 0

thread A:
    a = counter
    a = a + 1
    counter = a

thread B:
    b = counter
    b = b + 1
    counter = b
`;

export const RACE_PRESETS: Preset[] = [
  { id: 'counter', label: 'Two threads, one counter', source: COUNTER },
  {
    id: 'twice', label: 'Two rounds each', source: `shared counter = 0

thread A:
    repeat 2:
        a = counter
        a = a + 1
        counter = a

thread B:
    repeat 2:
        b = counter
        b = b + 1
        counter = b
`,
  },
  {
    id: 'separate', label: 'A counter each', source: `shared left = 0
shared right = 0

thread A:
    a = left
    a = a + 1
    left = a

thread B:
    b = right
    b = b + 1
    right = b
`,
  },
  {
    id: 'check-then-act', label: 'Last ticket', source: `shared tickets = 1
shared sold = 0

thread A:
    a = tickets
    if a > 0:
        tickets = a - 1
        atomic_add(sold, 1)

thread B:
    b = tickets
    if b > 0:
        tickets = b - 1
        atomic_add(sold, 1)
`,
  },
];

export const LOCK_PRESETS: Preset[] = [
  { id: 'counter', label: 'Counter with no lock', source: COUNTER },
  {
    // Check, then set: the two steps a home-made lock can't afford to have apart.
    id: 'homemade', label: 'A home-made lock: look at a flag, then set it', source: `shared counter = 0
shared flag = 0

thread A:
    busy = flag
    while busy == 1:
        busy = flag
    flag = 1
    a = counter
    a = a + 1
    counter = a
    flag = 0

thread B:
    busy = flag
    while busy == 1:
        busy = flag
    flag = 1
    b = counter
    b = b + 1
    counter = b
    flag = 0
`,
  },
  {
    id: 'spin', label: 'Spin lock from test_and_set', source: `shared counter = 0
shared flag = 0

thread A:
    busy = test_and_set(flag)
    while busy == 1:
        busy = test_and_set(flag)
    a = counter
    a = a + 1
    counter = a
    flag = 0

thread B:
    busy = test_and_set(flag)
    while busy == 1:
        busy = test_and_set(flag)
    b = counter
    b = b + 1
    counter = b
    flag = 0
`,
  },
  {
    id: 'cas', label: 'No lock: compare_and_swap and retry', source: `shared counter = 0

thread A:
    ok = 0
    while ok == 0:
        old = counter
        new = old + 1
        ok = compare_and_swap(counter, old, new)

thread B:
    ok = 0
    while ok == 0:
        old = counter
        new = old + 1
        ok = compare_and_swap(counter, old, new)
`,
  },
  {
    id: 'twice', label: 'One thread, the same lock twice', source: `shared total = 0
lock m

thread A:
    lock(m)
    t = total
    lock(m)        # a helper that also takes m
    total = t + 1
    unlock(m)
    unlock(m)
`,
  },
];

export const DEADLOCK_PRESETS: Preset[] = [
  {
    id: 'transfer', label: 'Two transfers, two locks', source: `shared alice = 100
shared bob = 100
lock a, b

thread T1:             # alice pays bob 10
    lock(a)
    lock(b)
    x = alice
    alice = x - 10
    y = bob
    bob = y + 10
    unlock(b)
    unlock(a)

thread T2:             # bob pays alice 20
    lock(b)
    lock(a)
    x = bob
    bob = x - 20
    y = alice
    alice = y + 20
    unlock(a)
    unlock(b)
`,
  },
  {
    id: 'philosophers', label: 'Three philosophers', source: `shared meals = 0
lock fork1, fork2, fork3

thread P1:
    lock(fork1)
    lock(fork2)
    atomic_add(meals, 1)
    unlock(fork2)
    unlock(fork1)

thread P2:
    lock(fork2)
    lock(fork3)
    atomic_add(meals, 1)
    unlock(fork3)
    unlock(fork2)

thread P3:
    lock(fork3)
    lock(fork1)
    atomic_add(meals, 1)
    unlock(fork1)
    unlock(fork3)
`,
  },
  {
    id: 'polite', label: 'Too polite: try, give up, try again', source: `shared done = 0
lock a, b

thread T1:
    ok = 0
    while ok == 0:
        lock(a)
        ok = try_lock(b)
        if ok == 1:
            atomic_add(done, 1)
            unlock(b)
        unlock(a)

thread T2:
    ok = 0
    while ok == 0:
        lock(b)
        ok = try_lock(a)
        if ok == 1:
            atomic_add(done, 1)
            unlock(a)
        unlock(b)
`,
  },
];

export const QUEUE_PRESETS: Preset[] = [
  {
    id: 'cv-if', label: 'One condition, tested with if', source: `queue q[1]
lock m
cond changed

thread P:
    repeat 2:
        lock(m)
        if len(q) == 1:
            wait(changed, m)
        push(q, 7)
        signal(changed)
        unlock(m)

thread C1:
    lock(m)
    if len(q) == 0:
        wait(changed, m)
    x = pop(q)
    signal(changed)
    unlock(m)

thread C2:
    lock(m)
    if len(q) == 0:
        wait(changed, m)
    y = pop(q)
    signal(changed)
    unlock(m)
`,
  },
  {
    id: 'sem', label: 'Three semaphores', source: `queue q[1]
semaphore slots = 1
semaphore items = 0
semaphore mutex = 1

thread P:
    repeat 2:
        sem_wait(slots)
        sem_wait(mutex)
        push(q, 7)
        sem_post(mutex)
        sem_post(items)

thread C1:
    sem_wait(items)
    sem_wait(mutex)
    x = pop(q)
    sem_post(mutex)
    sem_post(slots)

thread C2:
    sem_wait(items)
    sem_wait(mutex)
    y = pop(q)
    sem_post(mutex)
    sem_post(slots)
`,
  },
  {
    // Two producers and one consumer, so that the repaired program is not the preset above.
    id: 'sem-swapped', label: 'Two producers, two lines swapped', source: `queue q[1]
semaphore slots = 1
semaphore items = 0
semaphore mutex = 1

thread P1:
    sem_wait(slots)
    sem_wait(mutex)
    push(q, 7)
    sem_post(mutex)
    sem_post(items)

thread P2:
    sem_wait(mutex)
    sem_wait(slots)
    push(q, 8)
    sem_post(mutex)
    sem_post(items)

thread C:
    repeat 2:
        sem_wait(items)
        sem_wait(mutex)
        x = pop(q)
        sem_post(mutex)
        sem_post(slots)
`,
  },
  {
    // A semaphore that starts at 0 is a way to wait for something to have happened.
    id: 'join', label: 'Wait for a worker to finish', source: `shared result = 0
semaphore done = 0
watch seen

thread worker:
    result = 42
    sem_post(done)

thread parent:
    sem_wait(done)
    seen = result
`,
  },
];

const SB = (memory: 'direct' | 'tso') => `memory ${memory}
shared x = 0
shared y = 0
watch r1, r2

thread A:
    x = 1
    r1 = y

thread B:
    y = 1
    r2 = x
`;

export const ORDER_PRESETS: Preset[] = [
  { id: 'sb-direct', label: 'Writes land at once', source: SB('direct') },
  { id: 'sb-tso', label: 'The same, with store buffers', source: SB('tso') },
  {
    id: 'flags', label: 'A lock made of two flags', source: `memory tso
shared want_a = 0
shared want_b = 0
watch a_in, b_in

thread A:
    a_in = 0
    want_a = 1
    seen = want_b
    if seen == 0:
        a_in = 1       # A is inside

thread B:
    b_in = 0
    want_b = 1
    seen = want_a
    if seen == 0:
        b_in = 1       # B is inside
`,
  },
  {
    id: 'publish', label: 'Fill in, then announce', source: `memory tso
shared data = 0
shared ready = 0

thread W:
    data = 42
    ready = 1

thread R:
    r = ready
    if r == 1:
        d = data
        assert d == 42
`,
  },
];

export const LABS = { race: RACE_PRESETS, locks: LOCK_PRESETS, deadlock: DEADLOCK_PRESETS, queue: QUEUE_PRESETS, order: ORDER_PRESETS } as const;
export type LabKind = keyof typeof LABS;
