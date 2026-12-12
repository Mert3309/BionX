# Beden & FitGöz AI - Akıllı Beden ve Postür Asistanı
### TÜBİTAK 2204-B Yazılım, Yapay Zeka ve Sağlık Teknolojileri Projesi

Bu proje; web kamerası, telefon kamerası veya yüklenen fotoğraflar üzerinden çalışan, **MediaPipe Pose** derin öğrenme mimarisi ile donatılmış yerel (KVKK uyumlu) bir yapay zeka asistanıdır:

1. **👗 Beden & Kıyafet Ölçüm Modu:** Mesafeden bağımsız antropometrik boy kalibrasyonuyla omuz genişliği, kol uzunluğu, göğüs ve bel çevresi tahmini yapar; üst giyim (**XS–XXL**) ve alt giyim/pantolon (**W26–W42**) bedeni önerir. 3 saniye geri sayımlı ölçüm sabitleme, Google Alışveriş beden filtresi ve panoya rapor kopyalama özelliği içerir.
2. **🧍 Biyomekanik Postür & Duruş Analizi:** Omuz eğikliği, kalça/pelvis dengesi ve baş-boyun hizasını açısal olarak analiz eder; canlı **0–100 Postür Skoru** üretir ve ayakta/masa başı kullanım senaryolarında duruş bozukluğunda sesli/görsel uyarı verir.

---

## 📁 Proje Dosyaları
* **[index.html](index.html)**: 2 modlu kontrol paneli, canlı kamera/fotoğraf sahnesi ve analiz kartları.
* **[style.css](style.css)**: Koyu tema, dinamik HUD göstergeleri ve duyarlı (responsive) tasarım.
* **[app.js](app.js)**: MediaPipe Pose entegrasyonu, gerçek kalibrasyon güven skoru, postür puanlama motoru, Web Audio sesli uyarı ve `localStorage` profil yönetimi.
* **[baslat.bat](baslat.bat)**: Windows için Python yerel sunuculu tek tıkla başlatıcı.
* **[TUBITAK_PROJE_RAPORU.md](TUBITAK_PROJE_RAPORU.md)**: TÜBİTAK 2204-B yarışması proje raporu.

---

## 🚀 Nasıl Çalıştırılır?
1. Klasördeki **[baslat.bat](baslat.bat)** dosyasına çift tıklayın (Python varsa `http://localhost:8000` üzerinden başlatır).
2. Telefonunuzu kamera olarak bağlamak için telefonunuza ve bilgisayarınıza **Iriun Webcam** veya **DroidCam** kurup açılan listeden kamerayı seçebilirsiniz.
3. Kameranız yoksa **"Fotoğraftan Analiz Et"** butonuyla tam boy bir görsel yükleyerek sistemi anında test edebilirsiniz.
