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

## Abonelik `'error'` olayı (UC-3860 / UC-4570)

Abonelik `'error'` olayı `listen()` içinde dinlenir ve her durumda loglanır: node-nats-streaming close/unsubscribe sunucu hata yanıtını async olarak bu olayla yayar, dinleyici yoksa yakalanmamış istisna kapanışı keserdi. Ama olay her zaman kapanış hatası değildir (node-nats-streaming 0.3.2 `stan.js`), bu yüzden üç durum ayrılır (UC-4570, INC-2707 B1):

| Durum | Kaynak (`stan.js`) | Davranış |
|---|---|---|
| `'ready'`den ÖNCE, `stop()` yok (kurulum hatası) | `subscribe()`: geçersiz konu, bağlantı kapalı, istek hatası, sunucu `SubscriptionResponse` hatası (ardından inbox kaldırılır) | **Fatal:** `Subscription setup failed …` hatası `process.nextTick` ile fırlatılır (`cause` = özgün hata). Abonelik kalıcı ölüdür ve yeniden kurma yolu yoktur; süreç ayakta kalırsa pod sağlıklı görünür, mesaj sessizce işlenmez. Çekirdek servislerde `uncaughtException → gracefulShutdown`, entegrasyonlarda Node çökmesi: pod yeniden başlar, abonelik yeniden kurulur (#204 öncesi davranış). |
| `stop()` çağrıldıktan sonra | `closeOrUnsubscribe()`: `BAD_SUBSCRIPTION`, `CONN_CLOSED`, `NO_SERVER_SUPPORT`, sunucu yanıtı | Yalnız loglanır (kapanış yarıda kesilmesin). |
| `'ready'`den SONRA, `stop()` yok | `processMsg`: ayrıştırma hatası | Yalnız loglanır. Mesaj oluşmadı, ack yok, NATS yeniden teslim eder; her bozuk mesajda pod döngüsü olmasın. |

Sınır: `'timeout'` olayı (`subscribe` isteği yanıtsız kaldı) `'error'` değildir ve bu mantığa girmez; eskiden olduğu gibi işlenmez (sunucu isteği alıp yanıtı kaybolmuş olabilir). Taban sınıf iç alanı `setupConfirmed` da servis alt sınıflarıyla çakışmayacak özgün ad olarak seçildi.

**Sınırlar (bilinen, bilerek korunmadı):** `stop()` sonrası aynı örnekte `listen()` çağrılırsa `stopRequested` true kaldığı için yeni abonelik her mesajı ack'siz düşürür; `listen()` iki kez çağrılırsa ilk abonelik kapatılmadan üzerine yazılır. Dinleyici örneği tek `listen()` + tek `stop()` ömrü için tasarlandı; yeniden başlatma gerekiyorsa yeni örnek oluşturun. `drain()` BİLEREK eklenmedi: Trendyol `drain(timeoutMs): Promise<CommandDrainResult>` tanımlıyor, aynı adlı taban metot imza çakışması yaratırdı.

Test: `src/__tests__/baseListener.stop.uc3860.test.ts` ve `src/__tests__/baseListener.subscriptionError.uc4570.test.ts` (sahte/bellek içi abonelik, NATS'a bağlanmaz).
