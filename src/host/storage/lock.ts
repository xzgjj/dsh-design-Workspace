/**
 * 进程内串行锁（SPEC-P1 R-06）。
 *
 * 同一工程的所有写共用一条 promise 链；索引写用另一条。P1 只保证单进程，
 * 多进程同时打开时由 CLI `doctor` 提示"只开一个窗口"（不实现文件锁）。
 */

/** 单键串行队列；`run` 永远等前一个任务结束（无论成功失败）。 */
class KeyedLock {
  private readonly tails = new Map<string, Promise<unknown>>()

  /**
   * 排队执行。
   *
   * @param key - 锁键（工程 id 或 `index`）。
   * @param task - 临界区任务。
   */
  run<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve()
    const next = previous.then(task, task)
    this.tails.set(key, next.then(
      () => undefined,
      () => undefined,
    ))
    return next
  }
}

/** 进程级共享锁；Host 与测试都从这里取。 */
export const LOCKS = new KeyedLock()

