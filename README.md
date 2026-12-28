# FrameVault

GitHub-এ এনক্রিপ্ট করা ছবি রাখার জন্য একটি মোবাইল-ফ্রেন্ডলি গ্যালারি।

## চালু করার নিয়ম

1. GitHub-এ একটি নতুন repository তৈরি করুন। ব্যক্তিগত ছবির জন্য private repository ব্যবহার করা ভালো।
2. এই ফোল্ডারের **ভেতরের সব ফাইল ও ফোল্ডার** repository-র মূল অংশে আপলোড করুন। `vault-v1/manifest.json` অবশ্যই রাখুন। এটি আপনার দেওয়া পাসওয়ার্ড দিয়ে আগে থেকেই তৈরি করা আছে।
3. Repository Settings → Pages-এ যান। Deploy from a branch নির্বাচন করে আপনার branch ও `/ (root)` নির্বাচন করুন। GitHub Pages চালু করার সুবিধা আপনার repository ও পরিকল্পনার ওপর নির্ভর করে।
4. Pages-এর HTTPS ঠিকানাটি খুলুন। Repository settings থেকে GitHub username বা organization, repository name এবং branch দিন।
5. ছবি আপলোডের জন্য GitHub-এ fine-grained personal access token তৈরি করুন। শুধু এই repository নির্বাচন করে Contents-এর Read and write অনুমতি দিন। Private repository পড়তেও token লাগবে। Token গ্যালারিতে লিখুন এবং Save connection চাপুন।
6. Unlock vault চাপুন এবং আপনার নির্ধারিত পাসওয়ার্ড লিখুন। Upload photos দিয়ে ছবি যোগ করুন। পরে একই repository ও পাসওয়ার্ড দিয়ে আবার ছবি দেখতে পারবেন।

## Git দিয়ে আপলোড

এই ফোল্ডারের ভেতরে terminal খুলে নতুন repository-র ঠিকানা ব্যবহার করে চালান।

```sh
git init
git add -A
git commit -m "Add FrameVault"
git branch -M main
git remote add origin https://github.com/USERNAME/REPOSITORY.git
git push -u origin main
```

GitHub repository আগে থেকেই README সহ তৈরি করলে সেটির বিদ্যমান history আগে সমন্বয় করতে হবে। নতুন খালি repository ব্যবহার করলে উপরের ধাপ সহজ হয়।

## ব্যবহার

- একাধিক ছবি একসঙ্গে নির্বাচন করা বা পেজে টেনে আনা যায়।
- JPEG, PNG, WebP, GIF, AVIF ও BMP সমর্থিত। প্রতিটি ছবির সীমা 20 MiB।
- ছবিতে চাপলে বড় করে দেখা, ডাউনলোড ও বর্তমান branch থেকে মুছে ফেলা যায়।
- Favorites এই browser-এর local storage-এ থাকে। অন্য ডিভাইসে স্বয়ংক্রিয়ভাবে যায় না।
- Token শুধু চলমান পেজের মেমরিতে থাকে। Lock বা reload করার পর আবার দিতে হবে। Public repository পড়ার জন্য token ঐচ্ছিক, কিন্তু GitHub API rate limit প্রযোজ্য।
- Local preview-এর জন্য এই ফোল্ডারে `python -m http.server 8000` চালিয়ে `http://localhost:8000` খুলুন। Encryption-এর জন্য HTTPS বা localhost প্রয়োজন।

## নিরাপত্তা

ছবি ও ফাইলের নাম browser-এ AES-256-GCM দিয়ে এনক্রিপ্ট হয়। পাসওয়ার্ড থেকে PBKDF2-SHA256 (600,000 iterations) দিয়ে key তৈরি হয়। GitHub-এ encrypted files এবং salt থাকে। ছয় অঙ্কের পাসওয়ার্ড অনুমান করে offline আক্রমণ সম্ভব। সংবেদনশীল ছবির জন্য দীর্ঘ, অনন্য পাসওয়ার্ড বেশি নিরাপদ। পাসওয়ার্ড হারালে ছবি উদ্ধার করা যাবে না।

Token কখনো কোডে বা GitHub-এ commit করবেন না। কেবল আপনার নিজের বিশ্বস্ত Pages সাইটে token দিন। Repository private রাখুন এবং token-এর অনুমতি সীমিত রাখুন। ছবি মুছে ফেললেও Git history-তে আগের encrypted কপি থাকতে পারে। এই অ্যাপ GitHub account বা repository-তে অন্য কারও access বাতিল করে না।

প্রতিটি ছবি আলাদা Git commit তৈরি করে। বড় সংগ্রহে GitHub-এর storage, API rate limit এবং Pages build সীমা প্রযোজ্য। ছবি হারানো ঠেকাতে repository-র ব্যাকআপ রাখুন। বিদ্যমান vault-এর manifest বদলাবেন না।

