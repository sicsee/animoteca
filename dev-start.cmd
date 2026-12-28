@echo off 
cd /d "C:\Users\Nicolas Godinho\Documents\Projetos\Anime Plays" 
npx next dev -H 0.0.0.0 -p 3000 >> dev-server.log 2>> dev-server.err.log 
