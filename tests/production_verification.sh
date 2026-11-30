#!/bin/bash
# Build 4 Production Deployment Verification
# Tests the live GitHub Pages deployment

BASE_URL="https://building-with-ai-f26.github.io/ip2618-LinkWise"
APP_URL="$BASE_URL/app/"

echo "=== BUILD 4 PRODUCTION VERIFICATION ==="
echo ""
echo "Testing: $APP_URL"
echo ""

PASS=0
FAIL=0

check() {
  if [ $? -eq 0 ]; then
    echo "  ✓ $1"
    ((PASS++))
  else
    echo "  ✗ $1"
    ((FAIL++))
  fi
}

# 1. App accessibility
echo "1. App Accessibility"
curl -s -I "$APP_URL" | grep -q "200"
check "App returns HTTP 200"

curl -s "$APP_URL" | grep -q "LinkWise"
check "App HTML loads"

# 2. Privacy: No personal data
echo ""
echo "2. Privacy: No Personal Information Exposed"
! curl -s "${APP_URL}data/demo_schedule.json" | grep -qi "port imperial"
check "No 'Port Imperial' in demo schedule"

! curl -s "${APP_URL}data/demo_schedule.json" | grep -qi '"nyu"'
check "No 'NYU' in demo schedule"

! curl -s "${APP_URL}data/mock_schedule.json" | grep -q "morning_to_nyu"
check "No 'morning_to_nyu' sample in mock schedule"

! curl -s "${APP_URL}data/mock_schedule.json" | grep -q "evening_home"
check "No 'evening_home' sample in mock schedule"

# 3. Generic station names
echo ""
echo "3. Generic Station Names"
curl -s "${APP_URL}data/demo_schedule.json" | grep -q "North Station"
check "Demo uses 'North Station'"

curl -s "${APP_URL}data/demo_schedule.json" | grep -q "Transit Hub"
check "Demo uses 'Transit Hub'"

curl -s "${APP_URL}data/demo_schedule.json" | grep -q "Downtown Station"
check "Demo uses 'Downtown Station'"

curl -s "${APP_URL}data/mock_schedule.json" | grep -q "North Station"
check "Mock uses 'North Station'"

# 4. Demo isolation
echo ""
echo "4. Demo Isolation"
curl -s "${APP_URL}data/demo_schedule.json" | grep -q "demo_arrive_by_flagship"
check "Demo flagship exists"

curl -s "${APP_URL}data/demo_schedule.json" | grep -A 5 "demo_arrive_by_flagship" | grep -q '"demo": true'
check "Demo flagship marked demo:true"

# 5. Welcome screen & persistence
echo ""
echo "5. Welcome Screen & Persistence Features"
curl -s "${APP_URL}app.js" | grep -q "Welcome to LinkWise"
check "Welcome screen code present"

curl -s "${APP_URL}app.js" | grep -q "showToast"
check "Toast notification code present"

curl -s "${APP_URL}app.js" | grep -q "checkStorageAvailable"
check "Storage availability check present"

curl -s "${APP_URL}app.js" | grep -q "migratePersonalSamples"
check "Migration code present"

# 6. Mobile responsiveness
echo ""
echo "6. Mobile UI"
curl -s "${APP_URL}index.html" | grep -q "viewport-fit=cover"
check "Mobile viewport configured"

curl -s "${APP_URL}index.html" | grep -q ".welcome"
check "Welcome screen styles present"

curl -s "${APP_URL}index.html" | grep -q ".toast"
check "Toast styles present"

# 7. Restricted data NOT exposed
echo ""
echo "7. Restricted Data Protection"
curl -s -I "${APP_URL}data/path_schedule.json" | grep -q "404"
check "PATH schedule NOT publicly accessible (404)"

curl -s -I "${APP_URL}data/hblr_schedule.json" | grep -q "404"
check "HBLR schedule NOT publicly accessible (404)"

# 8. MTA Live Demo
echo ""
echo "8. MTA Live Demo"
curl -s "${APP_URL}data/mock_schedule.json" | grep -q "live_api_demo"
check "MTA live demo present"

curl -s "${APP_URL}data/mock_schedule.json" | grep -A 5 "live_api_demo" | grep -q '"demo": true'
check "MTA demo marked demo:true"

curl -s "${APP_URL}data/mock_schedule.json" | grep -A 5 "live_api_demo" | grep -q '"live": true'
check "MTA demo marked live:true"

# 9. Product Page
echo ""
echo "9. Product Page"
curl -s "$BASE_URL/" | grep -q "LinkWise"
check "Product Page accessible"

curl -s "$BASE_URL/" | grep -q "Screenshot shows illustrative demo data"
check "Product Page has demo data disclaimer"

# 10. PostHog analytics
echo ""
echo "10. PostHog Analytics"
curl -s "${APP_URL}index.html" | grep -q "posthog"
check "PostHog SDK present"

curl -s "${APP_URL}index.html" | grep -q "maskTextSelector"
check "Session replay masking configured"

# Summary
echo ""
echo "============================================================"
echo "Total: $((PASS + FAIL)) checks | $PASS passed | $FAIL failed"
echo ""

if [ $FAIL -eq 0 ]; then
  echo "✅ PRODUCTION DEPLOYMENT VERIFIED"
  exit 0
else
  echo "❌ PRODUCTION VERIFICATION FAILED"
  exit 1
fi
