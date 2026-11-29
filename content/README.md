# FairFamily — 영상·SNS 산출물

API·CLI: **`~/content-studio`** (`FAIRFAMILY_ROOT=/Users/chloe/fairfamily` in `.env`).

```
output/tiktok/{slug}/
output/youtube/{slug}/
output/shorts/{slug}/
  script.md, voice/, mj/, _preview/   # Deadclub과 동일 (content-studio paths --init)
```

**이미지 (Midjourney · 웹 우선)**  
- **빠름·비공개:** [midjourney.com/imagine](https://www.midjourney.com/imagine) + `WEB-paste-0N.txt` → `mj/0N.png`  
- ep01: `output/youtube/ep01/WEB-빠르게.md`  
- Discord `/imagine`은 느리고 public 채널에 보일 수 있음 (백업)  
- 한글 → 영문: `python main.py content prompt --brand fairfamily --hint "거실"`

**보이스 (Typecast)**  
- 브랜드 기본: `content/typecast_voice.txt` → 지금 **선영** (`tc_…` 한 줄).  
- 편마다 바꿀 때: `output/…/{slug}/voice/actor_id.txt`에 다른 `tc_…` (프로젝트가 브랜드 기본보다 우선).  
- 한 번만 덮어쓰기: `content tts … --actor-id tc_…`

```bash
python main.py content check   # ffmpeg OK 확인
python main.py content render --brand fairfamily --platform youtube --slug ep01
# → output/youtube/ep01/final.mp4  (mj/01… + voice/s1… 필요)
```


**SNS 업로드 (Upload-Post)**  
- 대시보드에서 프로필·YT/IG/틱톡 연결 → `content/upload_post_profile.txt`에 username  
- `python main.py content post --brand fairfamily --platform youtube --slug ep01 --title "…"`  
- 상세: `~/content-studio/docs/upload-post.md`

CapCut 대신 **ffmpeg** (`brew install ffmpeg`). Typecast는 **음성만** — 편집은 render.

웹 마케팅 카피·가이드 15편: `website/guide/` (유튜브 대본과 별도).
