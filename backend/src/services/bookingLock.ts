// In-process lock table to serialize concurrent operations per booking ID
const bookingLocks = new Map<string, Promise<void>>()

/**
 * Acquires an in-process lock for the specified booking ID.
 * Returns a release function that must be called when the operation finishes.
 */
export async function acquireBookingLock(bookingId: string): Promise<() => void> {
  while (bookingLocks.has(bookingId)) {
    try {
      await bookingLocks.get(bookingId)
    } catch {
      // Ignore errors from previous operation
    }
  }

  let releaseLock!: () => void
  const lockPromise = new Promise<void>((resolve) => {
    releaseLock = resolve
  })

  bookingLocks.set(bookingId, lockPromise)

  let released = false
  return () => {
    if (!released) {
      released = true
      if (bookingLocks.get(bookingId) === lockPromise) {
        bookingLocks.delete(bookingId)
      }
      releaseLock()
    }
  }
}

/**
 * Executes an action inside a transaction while holding an exclusive lock on the booking.
 *
 * In PostgreSQL:
 *   Executes `SELECT * FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE`,
 *   which acquires a database-level RowShare/Exclusive tuple lock across all connections/nodes.
 *   Under Read Committed, once acquired, it returns the latest committed version of the row.
 *
 * In InMemoryPrismaClient (tests/dev):
 *   Uses the in-process async mutex to serialize transactions for the same booking,
 *   guaranteeing identical sequential consistency and fresh reads.
 */
export async function withLockedBooking<T>(
  prisma: any,
  bookingId: string,
  action: (tx: any, lockedBooking: any) => Promise<T>
): Promise<T> {
  const release = await acquireBookingLock(bookingId)
  try {
    return await prisma.$transaction(async (tx: any) => {
      let lockedBooking: any = null
      if (typeof tx.$queryRaw === 'function' && !tx._isInMemory) {
        // Parameterized PostgreSQL raw query: SELECT * FROM "Booking" WHERE "id" = $1 FOR UPDATE
        const rows: any[] = await tx.$queryRaw`
          SELECT * FROM "Booking" WHERE "id" = ${bookingId} FOR UPDATE
        `
        lockedBooking = rows[0] || null
      } else {
        lockedBooking = await tx.booking.findUnique({ where: { id: bookingId } })
      }
      return await action(tx, lockedBooking)
    })
  } finally {
    release()
  }
}
