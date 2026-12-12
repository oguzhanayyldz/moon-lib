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

`stop()` çağırmayan mevcut `listen()` kullanıcıları değişmeden çalışır. Taban sınıfın iç alanları (`activeSubscription`, `stopRequested`, `pendingHandlers`, `stopIdleWaiters`, `stopPromise`) servis alt sınıflarının `subscription/draining/inFlight/idleWaiters/drainPromise` alanlarıyla çakışmayacak adlarla seçildi. (İlk sürümde taban `idleWaiters` kullanıyordu ve Trendyol'un aynı adlı private alanıyla TS2415 veriyordu; INC-204'te `stopIdleWaiters`'a çevrildi. Çakışmayı `baseListener.stop.uc3860.test.ts` içindeki Trendyol-şekilli alt sınıf derleme zamanında kilitler.)

Abonelik `'error'` olayı `listen()` içinde dinlenir ve loglanır: node-nats-streaming close/unsubscribe sunucu hata yanıtını async olarak bu olayla yayar, dinleyici yoksa yakalanmamış istisna kapanışı keserdi.

**Sınırlar (bilinen, bilerek korunmadı):** `stop()` sonrası aynı örnekte `listen()` çağrılırsa `stopRequested` true kaldığı için yeni abonelik her mesajı ack'siz düşürür; `listen()` iki kez çağrılırsa ilk abonelik kapatılmadan üzerine yazılır. Dinleyici örneği tek `listen()` + tek `stop()` ömrü için tasarlandı; yeniden başlatma gerekiyorsa yeni örnek oluşturun. `drain()` BİLEREK eklenmedi: Trendyol `drain(timeoutMs): Promise<CommandDrainResult>` tanımlıyor, aynı adlı taban metot imza çakışması yaratırdı.

Test: `src/__tests__/baseListener.stop.uc3860.test.ts` (sahte/bellek içi abonelik, NATS'a bağlanmaz).
