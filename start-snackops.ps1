cd C:\Users\Acer\snack-agent-studio
$env:NEXT_DIST_DIR=".next-dev"
Start-Process "C:\Program Files\Google\Chrome\Application\chrome.exe" "http://localhost:3001"
npx next dev -p 3001