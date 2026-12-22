# Reciters' photos

Put each reciter's photo in this folder, named exactly as in the list below.

- **Name:** the reciter's code, for example `mishary-alafasy.jpg`. The English name in the list,
  spelled exactly so, works too. `.jpg`, `.jpeg`, `.png`, `.webp` and `.avif` all work; one file for
  each reciter, and never one picture for two.
- **Size:** 640 × 640 pixels or more is best, but every photo is used, however small. One under 320
  pixels looks soft where it is drawn large (the reciter's page, behind the player).
- **Framing:** the face near the middle, in the upper part. A photo is cropped to a square: centred,
  and near the top of a tall one. Where that leaves the face small or off to a side, `crops.json`
  here names another square: `"mishary-alafasy": [left, top, side]`, in the photo's own pixels. A
  photo replaced by another needs its line there changed or removed.
- **Missing photos are fine:** that reciter keeps the monogram (the first letter of the name).
- **Rights:** the repository is public, so whatever is committed here can be seen and downloaded by
  anyone. Use photos you may publish. If a photo's licence asks for a credit, note it with the photo:
  the credit belongs on the About page.

These files are never served as they are. Nothing changes on the site until they are imported:

```bash
python3 -I scripts/reciter-photos.py
```

This writes small WebP copies to `public/reciter-photos/` and the manifest
`content/reciter-photos.json`, and names every file it left out, and why.

## The 220 file names

Written by `python3 -I scripts/reciter-photos.py --list` from `content/reciters.json`.

<!-- list:start -->
| File | Name | الاسم |
|---|---|---|
| `abdulaziz-ahmad.jpg` | Abdul Aziz Al-Ahmad | عبدالعزيز الأحمد |
| `abdulaziz-asiri.jpg` | Abdulaziz Alasiri | عبدالعزيز العسيري |
| `abdulaziz-turki.jpg` | Abdulaziz Alturki | عبدالعزيز التركي |
| `abdulaziz-zahrani.jpg` | Abdulaziz Az-Zahrani | عبدالعزيز الزهراني |
| `abdulbadi-ghailan.jpg` | Abdulbadi Ghailan | عبدالبديع غيلان |
| `abdulbari-muhammad.jpg` | Abdulbari Mohammad | عبدالبارئ محمد |
| `abdulbari-thubaiti.jpg` | Abdelbari Al-Toubayti | عبدالبارئ الثبيتي |
| `abdulbasit-abdulsamad.jpg` | Abdulbasit Abdulsamad | عبدالباسط عبدالصمد |
| `abdulelah-aoun.jpg` | Abdulelah bin Aoun | عبدالإله بن عون |
| `abdulghani-abdullah.jpg` | Abdulghani Abdullah | عبدالغني عبدالله |
| `abdulhadi-kanakeri.jpg` | Abdulhadi Kanakeri | عبدالهادي أحمد كناكري |
| `abdulkareem-hazmi.jpg` | Abdulkareem Alhazmi | عبدالكريم الحازمي |
| `abdullah-abdal.jpg` | Abdullah Abdal | عبدالله عبدل |
| `abdullah-basfar.jpg` | Abdullah Basfer | عبدالله بصفر |
| `abdullah-buaijan.jpg` | Abdullah Albuajan | عبدالله البعيجان |
| `abdullah-bukhari.jpg` | Abdullah Bukhari | عبدالله بخاري |
| `abdullah-buraimi.jpg` | Abdullah Al-Burimi | عبدالله البريمي |
| `abdullah-fahmi.jpg` | Abdullah Fahmi | عبدالله فهمي |
| `abdullah-ghailan.jpg` | Abdullah Qaulan | عبدالله غيلان |
| `abdullah-juhani.jpg` | Abdullah Al-Johany | عبدالله عواد الجهني |
| `abdullah-kamel.jpg` | Abdullah Kamel | عبدالله كامل |
| `abdullah-kandari.jpg` | Abdullah Al-Kandari | عبدالله الكندري |
| `abdullah-khalaf.jpg` | Abdullah Al-Khalaf | عبدالله الخلف |
| `abdullah-khayyat.jpg` | Abdullah Khayyat | عبدالله خياط |
| `abdullah-matrood.jpg` | Abdullah Al-Mattrod | عبدالله المطرود |
| `abdullah-mishal.jpg` | Abdullah Al-Mishal | عبدالله المشعل |
| `abdullah-mousa.jpg` | Abdullah Al-Mousa | عبدالله الموسى |
| `abdullah-qarafi.jpg` | Abdullah Alqarafi | عبدالله القرافي |
| `abdulmajeed-arkani.jpg` | Abdulmajeed Al-Arkani | عبدالمجيد الأركاني |
| `abdulmalik-askar.jpg` | Abdulmalik Alaskar | عبدالملك العسكر |
| `abdulmohsen-askar.jpg` | Abdulmohsin Al-Askar | عبدالمحسن العسكر |
| `abdulmohsen-harthi.jpg` | Abdulmohsin Al-Harthy | عبدالمحسن الحارثي |
| `abdulmohsen-obaikan.jpg` | Abdulmohsin Al-Obaikan | عبدالمحسن العبيكان |
| `abdulmohsen-qasim.jpg` | Abdulmohsen Al-Qasim | عبدالمحسن القاسم |
| `abdulrahman-badr.jpg` | Abdul Rahman bin Abdul Razzaq Al Badr | عبدالرحمن بن عبدالرزاق البدر |
| `abdulrahman-majed.jpg` | Abdulrahman Al-Majed | عبدالرحمن الماجد |
| `abdulrahman-oosi.jpg` | Abdulrahman Aloosi | عبدالرحمن العوسي |
| `abdulrahman-shahat.jpg` | Abdulrahman Alshahhat | عبدالرحمن الشحات |
| `abdulrahman-sudais.jpg` | Abdulrahman Alsudaes | عبدالرحمن السديس |
| `abdulrahman-suwayid.jpg` | Abdulrahman Alsuwayid | عبدالرحمن السويّد |
| `abdulrasheed-sufi.jpg` | Abdulrasheed Soufi | عبدالرشيد صوفي |
| `abdulwadood-haneef.jpg` | Abdulwadood Haneef | عبدالودود حنيف |
| `abdulwali-arkani.jpg` | Abdulwali Al-Arkani | عبدالولي الأركاني |
| `abubakr-shatri.jpg` | Shaik Abu Bakr Al Shatri | شيخ أبو بكر الشاطري |
| `adel-kalbani.jpg` | Adel Al-Khalbany | عادل الكلباني |
| `adel-rayyan.jpg` | Adel Ryyan | عادل ريان |
| `ahmad-ajmi.jpg` | Ahmad Al-Ajmy | أحمد بن علي العجمي |
| `ahmad-amer.jpg` | Ahmed Amer | أحمد عامر |
| `ahmad-deeban.jpg` | Ahmad Deban | أحمد ديبان |
| `ahmad-hawashi.jpg` | Ahmad Al-Hawashi | أحمد الحواشي |
| `ahmad-hudhaifi.jpg` | Ahmad Alhuthaifi | أحمد الحذيفي |
| `ahmad-humaid.jpg` | Ahmad Talib bin Humaid | أحمد طالب بن حميد |
| `ahmad-masarawi.jpg` | Ahmad Issa Al Maasaraawi | أحمد عيسى المعصراوي |
| `ahmad-naina.jpg` | Ahmad Nauina | أحمد نعينع |
| `ahmad-nufais.jpg` | Ahmad Al Nufais | أحمد النفيس |
| `ahmad-saber.jpg` | Ahmad Saber | أحمد صابر |
| `ahmad-saud.jpg` | Ahmad Saud | أحمد سعود |
| `ahmad-shaheen.jpg` | Ahmad Shaheen | أحمد خليل شاهين |
| `ahmad-suwailem.jpg` | Ahmed Al-Swailem | أحمد السويلم |
| `ahmad-tarabulsi.jpg` | Ahmad Khader Al-Tarabulsi | أحمد خضر الطرابلسي |
| `akhil-rawa.jpg` | Akhil Abdulhayy Rawa | أخيل عبدالحي روا |
| `akram-alaqmi.jpg` | Akram Alalaqmi | أكرم العلاقمي |
| `ali-abuhashim.jpg` | Ali Abo-Hashim | علي أبو هاشم |
| `ali-hudhaifi.jpg` | Ali Alhuthaifi | علي بن عبدالرحمن الحذيفي |
| `ali-jaber.jpg` | Ali Jaber | علي جابر |
| `ali-souissi.jpg` | Ali Hajjaj Alsouasi | علي حجاج السويسي |
| `alijon-hamdan.jpg` | Alijon Qori | عليجان قوري حمدان |
| `anas-emadi.jpg` | Anas Alemadi | أنس العمادي |
| `ashri-omran.jpg` | Alashri Omran | العشري عمران |
| `asim-luhaidan.jpg` | Asim Al-Luhaidan | عاصم اللحیدان |
| `ayman-rushdi-swaid.jpg` | Ayman Rushdi Swaid | أيمن رشدي سويد |
| `badr-turki.jpg` | Bader Alturki | بدر التركي |
| `bandar-baleela.jpg` | Bandar Balilah | بندر بليله |
| `dawood-hamza.jpg` | Dawood Hamza | داود حمزة |
| `fahad-kandari.jpg` | Fahad Al-Kandari | فهد الكندري |
| `fahad-otaibi.jpg` | Fahad Al-Otaibi | فهد العتيبي |
| `faisal-hajri.jpg` | Faisal Al-Hajry | فيصل الهاجري |
| `fares-abbad.jpg` | Fares Abbad | فارس عباد |
| `fawaz-kaabi.jpg` | Fawaz Alkabi | فواز الكعبي |
| `fouad-khamiri.jpg` | Fouad Alkhamery | فؤاد الخامري |
| `haitham-dukhain.jpg` | Haitham Aldukhain | هيثم الدخين |
| `haitham-jadani.jpg` | Hitham Aljadani | هيثم الجدعاني |
| `hamad-daghriri.jpg` | Hamad Al Daghriri | حمد الدغريري |
| `hani-rifai.jpg` | Hani Arrifai | هاني الرفاعي |
| `haroon-baqai.jpg` | Haroon Baqai | هارون بقائي |
| `hashim-abudalal.jpg` | Hashim Abu Dalal | هاشم أبو دلال |
| `hassan-daghriri.jpg` | Hassan Aldaghriri | حسن الدغريري |
| `hassan-saleh.jpg` | Hasan Saleh | حسن صالح |
| `hatem-waer.jpg` | Hatem Fareed Alwaer | حاتم فريد الواعر |
| `hazza-balushi.jpg` | Hazza Al-Balushi | هزاع البلوشي |
| `husayni-azazi.jpg` | Alhusayni Al-Azazi | الحسيني العزازي |
| `hussain-sheikh.jpg` | Hussain Alshaik | حسين آل الشيخ |
| `ibrahim-akhdar.jpg` | Ibrahim Al-Akdar | إبراهيم الأخضر |
| `ibrahim-asiri.jpg` | Ibrahim Al-Asiri | إبراهيم العسيري |
| `ibrahim-dosari.jpg` | Ibrahim Aldosari | إبراهيم الدوسري |
| `ibrahim-jibreen.jpg` | Ibrahim Al-Jebreen | إبراهيم الجبرين |
| `ibrahim-jormy.jpg` | Ibrahim Aljormy | إبراهيم الجرمي |
| `ibrahim-saadan.jpg` | Ibrahem Assadan | إبراهيم السعدان |
| `ibrahim-shahri.jpg` | Ibrahim Al-Shahri | إبراهيم الشهري |
| `idrees-abkar.jpg` | Idrees Abkr | إدريس أبكر |
| `imad-hafez.jpg` | Emad Hafez | عماد زهير حافظ |
| `islam-sobhi.jpg` | Islam Sobhi | إسلام صبحي |
| `issa-sanankoua.jpg` | Issa Omar Sanankoua | عيسى عمر سناكو |
| `jamaan-osaimi.jpg` | Jamaan Alosaimi | جمعان العصيمي |
| `jamal-abdullah.jpg` | Jamal Shaker Abdullah | جمال شاكر عبدالله |
| `jamaluddin-zailai.jpg` | Jamal Addeen Alzailaie | جمال الدين الزيلعي |
| `junaid-abdullah.jpg` | Junaid Adam Abdullah | جنيد آدم عبدالله |
| `khalid-abdulkafi.jpg` | Khalid Abdulkafi | خالد عبدالكافي |
| `khalid-ghamdi.jpg` | Khalid Algamdi | خالد الغامدي |
| `khalid-jalil.jpg` | Khalid Al-Jileel | خالد الجليل |
| `khalid-mohammadi.jpg` | Khalid Mohammadi | خالد كريم محمدي |
| `khalid-mohanna.jpg` | Khalid Almohana | خالد المهنا |
| `khalid-qahtani.jpg` | Khaled Al-Qahtani | خالد القحطاني |
| `khalid-sharekh.jpg` | Khalid Alsharekh | خالد الشارخ |
| `khalid-shuraimi.jpg` | Khalid Al-Shoraimy | خالد الشريمي |
| `khalid-wahaibi.jpg` | Khalid Al-Wehabi | خالد الوهيبي |
| `khalid-ziyadi.jpg` | Khalid Alziyadi | خالد الزيادي |
| `khalifa-tunaiji.jpg` | Khalifa Altunaiji | خليفة الطنيجي |
| `lafi-oni.jpg` | Lafi Al-Oni | لافي العوني |
| `maher-muaiqly.jpg` | Maher Al Meaqli | ماهر المعيقلي |
| `maher-shakhashiro.jpg` | Maher Shakhashero | ماهر شخاشيرو |
| `mahmoud-abdulhakam.jpg` | Mahmoud Abdul Hakam | محمود عبدالحكم |
| `mahmoud-banna.jpg` | Mahmoud Ali Albanna | محمود علي البنا |
| `mahmoud-harfoush.jpg` | Mahmoud Harfoush | محمود حرفوش |
| `mahmoud-husary.jpg` | Mahmoud Khalil Al-Hussary | محمود خليل الحصري |
| `mahmoud-rifai.jpg` | Mahmood Al rifai | محمود الرفاعي |
| `majed-anazi.jpg` | Majed Al-Enezi | ماجد العنزي |
| `majed-zamil.jpg` | Majed Al-Zamil | ماجد الزامل |
| `malallah-jaber.jpg` | Mal-Allah Abdulrhman Aljaber | مال الله عبدالرحمن الجابر |
| `mansour-salimi.jpg` | Mansour Al-Salemi | منصور السالمي |
| `mishary-alafasy.jpg` | Mishary Alafasi | مشاري العفاسي |
| `moeedh-harthi.jpg` | Moeedh Alharthi | معيض الحارثي |
| `muammar-za.jpg` | Muamar (From Indonesia) | معمر الأندونيسي |
| `muftah-saltani.jpg` | Muftah Alsaltany | مفتاح السلطني |
| `muhammad-abdulkareem.jpg` | Mohammad Abdullkarem | محمد عبدالكريم |
| `muhammad-ali.jpg` | Mohammed Hafas Ali | محمد حفص علي |
| `muhammad-anuar.jpg` | Muhammed Khairul Anuar | محمد خير النور |
| `muhammad-ayyub.jpg` | Mohammed Ayyub | محمد أيوب |
| `muhammad-barrak.jpg` | Mohammed Al-Barrak | محمد البراك |
| `muhammad-bukhait.jpg` | Mohammad Albukheet | محمد البخيت |
| `muhammad-burhaji.jpg` | Muhammad Burhaji | محمد برهجي |
| `muhammad-dibirov.jpg` | Mohammad Dibirov | محمد ديبيروف |
| `muhammad-faqih.jpg` | Muhammad Al Faqih | محمد الفقيه |
| `muhammad-hafiz.jpg` | Muhammad Al-Hafiz | محمد الحافظ |
| `muhammad-jibreel.jpg` | Mohammed Jibreel | محمد جبريل |
| `muhammad-khalil.jpg` | Mohammad Khalil Al-Qari | محمد خليل القارئ |
| `muhammad-khan.jpg` | Mohammed Osman Khan | محمد عثمان خان |
| `muhammad-luhaidan.jpg` | Mohammed Al-Lohaidan | محمد اللحيدان |
| `muhammad-minshawi.jpg` | Mohammed Siddiq Al-Minshawi | محمد صديق المنشاوي |
| `muhammad-monshed.jpg` | Mohammad AlMonshed | محمد المنشد |
| `muhammad-muhaisni.jpg` | Mohammed Al-Muhasny | محمد المحيسني |
| `muhammad-refaat.jpg` | Mohammad Refat | محمد رفعت |
| `muhammad-shah.jpg` | Mohammad Saleh Alim Shah | محمد صالح عالم شاه |
| `muhammad-shareef.jpg` | Mohammad Rashad Alshareef | محمد رشاد الشريف |
| `muhammad-tablawi.jpg` | Mohammad Al-Tablaway | محمد الطبلاوي |
| `muhammad-zubaidi.jpg` | Mohammed Al-Zubaidi | محمد الزبيدي |
| `mukhtar-haj.jpg` | Mukhtar Al-Haj | مختار الحاج |
| `musa-bilal.jpg` | Mousa Bilal | موسى بلال |
| `mustafa-azzawi.jpg` | Mustafa raad Alazawy | مصطفى رعد العزاوي |
| `mustafa-ismail.jpg` | Mustafa Ismail | مصطفى إسماعيل |
| `mustafa-lahouni.jpg` | Mustafa Al-Lahoni | مصطفى اللاهوني |
| `nabil-rifai.jpg` | Nabil Al Rifay | نبيل الرفاعي |
| `nadhir-maliki.jpg` | Nathier Almalki | نذير المالكي |
| `nasser-asfour.jpg` | Nasser Alosfor | ناصر العصفور |
| `nasser-majed.jpg` | Nasser Almajed | ناصر الماجد |
| `nasser-obaid.jpg` | Nasser Al obaid | ناصر العبيد |
| `nasser-qatami.jpg` | Nasser Alqatami | ناصر القطامي |
| `neama-hassan.jpg` | Neamah Al-Hassan | نعمة الحسان |
| `omar-duraiwiz.jpg` | Omar Al Darweez | عمر الدريويز |
| `othman-ansari.jpg` | Othman Al-Ansary | عثمان الأنصاري |
| `peshawa-kurdi.jpg` | Peshawa Qadr Al-Kurdi | بيشه وا قادر الكردي |
| `raad-kurdi.jpg` | Raad Al Kurdi | رعد محمد الكردي |
| `rachid-belalia.jpg` | Rachid Belalya | رشيد بلعالية |
| `ramadan-shakoor.jpg` | Ramadan Shakoor | رمضان شكور |
| `rami-duais.jpg` | Rami Aldeais | رامي الدعيس |
| `rodziah-abdulrahman.jpg` | Rodziah Abdulrahman | رضية عبدالرحمن |
| `rogayah-sulong.jpg` | Rogayah Sulong | رقية سولونق |
| `saad-ghamdi.jpg` | Saad Al-Ghamdi | سعد الغامدي |
| `saad-muqrin.jpg` | Saad Almqren | سعد المقرن |
| `saber-abdulhakam.jpg` | Saber Abdulhakm | صابر عبدالحكم |
| `sahl-yassin.jpg` | Sahl Yassin | سهل ياسين |
| `saidin-abdulrahman.jpg` | Saidin Abdulrahman | سيدين عبدالرحمن |
| `salah-budair.jpg` | Salah Albudair | صلاح البدير |
| `salah-bukhatir.jpg` | Slaah Bukhatir | صلاح بو خاطر |
| `salah-hashim.jpg` | Salah Alhashim | صلاح الهاشم |
| `salah-musalli.jpg` | Salah Musali | صلاح مصلي |
| `saleh-habdan.jpg` | Saleh Al-Habdan | صالح الهبدان |
| `saleh-quraishi.jpg` | Saleh Alquraishi | صالح القريشي |
| `saleh-sahood.jpg` | Saleh Alsahood | صالح الصاهود |
| `saleh-shamrani.jpg` | Saleh Alshamrani | صالح الشمراني |
| `saleh-talib.jpg` | Saleh Al-Talib | صالح آل طالب |
| `salman-otaibi.jpg` | Salman Alotaibi | سلمان العتيبي |
| `salman-siddiq.jpg` | Salman Alsadeiq | سلمان الصديق |
| `sami-dosari.jpg` | Sami Al-Dosari | سامي الدوسري |
| `sami-hassan.jpg` | Sami Al-Hasn | سامي الحسن |
| `sapinah-mamat.jpg` | Sapinah Mamat | سابينة مامات |
| `saud-shuraim.jpg` | Saud Al-Shuraim | سعود الشريم |
| `sayed-hashemi.jpg` | Sayed Ahmad Hashemi | سيد أحمد هاشمي |
| `sayed-ramadan.jpg` | Sayeed Ramadan | سيد رمضان |
| `shaban-sayyad.jpg` | Shaban Al-Sayiaad | شعبان الصياد |
| `shirzad-taher.jpg` | Shirazad Taher | شيرزاد عبدالرحمن طاهر |
| `tawfeeq-sayegh.jpg` | Tawfeeq As-Sayegh | توفيق الصايغ |
| `wadee-yamani.jpg` | Wadeea Al-Yamani | وديع اليمني |
| `waleed-dulaimi.jpg` | Walid Al-Dulaimi | وليد الدليمي |
| `waleed-shamsan.jpg` | Alwaleed Alshamsan | الوليد الشمسان |
| `wasel-methen.jpg` | Wasel Almethen | واصل المذن |
| `wishear-arbili.jpg` | Wishear Hayder Arbili | وشيار حيدر اربيلي |
| `yahya-hawwa.jpg` | Yahya Hawwa | يحيى حوا |
| `yasser-dosari.jpg` | Yasser Al-Dosari | ياسر الدوسري |
| `yasser-faylakawi.jpg` | Yasser Al-Faylakawi | ياسر الفيلكاوي |
| `yasser-qurashi.jpg` | Yasser Al-Qurashi | ياسر القرشي |
| `yasser-salama.jpg` | Yasser Salamah | ياسر سلامة |
| `yousef-ahmad.jpg` | Yousef Bin Noah Ahmad | يوسف بن نوح أحمد |
| `yousef-aidarous.jpg` | Yusuf ALaidroos | يوسف العيدروس |
| `yousef-shoaey.jpg` | Yousef Alshoaey | يوسف الشويعي |
| `youssef-edghouch.jpg` | Youssef Edghouch | يوسف الدغوش |
| `zain-ahmad.jpg` | Alzain Mohammad Ahmad | الزين محمد أحمد |
| `zakaria-hamama.jpg` | Zakaria Hamamah | زكريا حمامة |
| `zaki-daghistani.jpg` | Zaki Daghistani | زكي داغستاني |
| `zamri-abdullah.jpg` | Ustaz Zamri | أستاذ زامري |
<!-- list:end -->
