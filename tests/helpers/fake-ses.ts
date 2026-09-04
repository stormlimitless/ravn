import type { SesSender, SesSendInput } from '@/lib/ses/sender'

export class FakeSesSender implements SesSender {
  calls: SesSendInput[] = []
  private failures: Array<{ name: string; statusCode?: number }> = []
  private counter = 0

  failNext(name: string, times = 1, statusCode?: number) {
    for (let i = 0; i < times; i++) this.failures.push({ name, statusCode })
  }

  async sendEmail(input: SesSendInput) {
    const failure = this.failures.shift()
    if (failure) {
      const e = new Error(`${failure.name} from fake SES`)
      e.name = failure.name
      Object.assign(e, { $metadata: { httpStatusCode: failure.statusCode ?? 400 } })
      throw e
    }
    this.calls.push(input)
    return { messageId: `fake-${++this.counter}` }
  }
}
