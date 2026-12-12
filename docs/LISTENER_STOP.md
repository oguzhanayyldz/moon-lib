# Listener.stop() — kalıcı kapanış (UC-3860)

`Listener` (`src/common/events/base-listener.ts`) SIGTERM kapanışı için `stop(timeoutMs = 30000)` sunar.
Bu, UC-2090'da Trendyol komut dinleyicisinde `listen()` sarmalıyla yapılan yakalamanın kütüphaneye taşınmış hâlidir.

## Davranış

1. **Yeni mesajı keser.** `stop()` sonrası gelen mesaj `onMessage`'a ulaşmaz ve ack'lenmez; abonelik kapanınca NATS yeniden teslim eder.
2. **Süren işleyiciyi bekler** (en çok `timeoutMs`). Yalnız Promise dönen `onMessage` sayılır; senkron olanlar dönüşte biter. İşin kendi `msg.ack()` çağrısı bu sürede gider.
3. **Aboneliği EN SON kapatır.** node-nats-streaming'de `Subscription.close()` hemen "kapalı" sayılır ve kapalı abonelikte `msg.ack()` sessizce düşer (RV2426-1); bu yüzden kapatma beklemeden sonra gelir. `'closed'` olayı beklenir, 2 sn yedek zamanlayıcı vardır.
4. Dönüş: `{ drained, inFlight }`. Süre dolduysa `drained: false` (süren iş kesilir; kilit TTL'i ve yeniden teslim devralır).
5. Tekrar çağrı aynı sözü döner. `listen()` çağrılmadıysa hemen çözülür. **NATS bağlantısını kapatmaz**; çağıran kapatır.

## Önerilen kapanış sırası (servis `index.ts`)

`pauseShared` (BullMQ worker yeni iş almasın) → `listener.stop(timeout)` → `closeShared` (≤ birkaç sn sınırla) → bağlantılar.
Sıra moon-lib'de değil, servisin `gracefulShutdown`'ındadır (RV2426-4); orada testle kilitlenmelidir.

## Geriye uyumluluk

`stop()` çağırmayan mevcut `listen()` kullanıcıları değişmeden çalışır. Taban sınıfın iç alanları (`activeSubscription`, `stopRequested`, `pendingHandlers`, `idleWaiters`, `stopPromise`) servis alt sınıflarının `subscription/draining/inFlight/drainPromise` alanlarıyla çakışmayacak adlarla seçildi. `drain()` BİLEREK eklenmedi: Trendyol `drain(timeoutMs): Promise<CommandDrainResult>` tanımlıyor, aynı adlı taban metot imza çakışması yaratırdı.

Test: `src/__tests__/baseListener.stop.uc3860.test.ts` (sahte/bellek içi abonelik, NATS'a bağlanmaz).
