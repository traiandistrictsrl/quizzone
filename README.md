# Il quizzone di Natale

Quiz a squadre per più dispositivi: uno conduce, gli altri si prenotano dal telefono. Il primo che preme risponde.

## Metterlo online con GitHub Pages

1. Su GitHub crea un repository pubblico, per esempio `quizzone`.
2. Con **Add file > Upload files** carica tutti i file di questa cartella (non lo zip).
3. Apri **Settings > Pages**. Sotto *Branch* scegli `main` e `/ (root)`, poi **Save**.
4. Dopo qualche minuto il gioco risponde a `https://TUO-NOME.github.io/quizzone/`.

## Installarlo

- **Android:** apri il link in Chrome e tocca "Installa sul dispositivo".
- **iPhone:** apri il link in Safari, tocca Condividi e poi "Aggiungi alla schermata Home".

## Giocare

1. Il conduttore tocca **Conduco io** e sceglie giocatori, squadre, argomenti e durata.
2. Gli altri inquadrano il QR, oppure scrivono il codice di 4 cifre, e toccano il proprio nome.
3. Una TV o un computer può entrare con lo stesso codice e fare da tabellone.
4. Il conduttore fa uscire la domanda. Il primo che si prenota risponde a voce e il conduttore decide: giusto o sbagliato.
5. Se la risposta è sbagliata, gli altri possono prenotarsi di nuovo.

Serve internet su tutti i dispositivi. Va bene qualsiasi rete, anche mista tra Wi-Fi e dati mobili. I messaggi della partita (nomi dei giocatori, risposte, punti) passano in chiaro da due server pubblici gratuiti, EMQX e HiveMQ: usate nomi o soprannomi, niente dati personali. Fanno eccezione le foto usate come avatar: viaggiano cifrate tra i telefoni e non vengono salvate online. Il conduttore deve tenere il gioco aperto sullo schermo.

## Come si risponde

Nel passo della durata scegli tu: **a voce** (decide il conduttore) oppure **toccando la risposta** (chi si prenota sceglie sul telefono e il gioco corregge).

## Cosa si imposta all'inizio

- **Chi risponde:** chi si prenota per primo, oppure tutti insieme dal telefono.
- **Difficoltà:** facili, medie, difficili, con punti diversi se vuoi (5, 10, 15).
- **Formula:** partita unica o torneo a eliminazione da 3 a 32 squadre, dai sedicesimi alla finale.
- **Chi conduce può giocare:** scegli il tuo nome; il gioco ti nasconde le risposte e ti dà il pulsante.
- **Sarabanda:** domande musicali in più, ogni 3, 5 o 10, oppure lanciate da te quando vuoi. I testi delle battute sono in `battute.js`.
- **Extra:** battute anche a voce, jolly, domanda finale con puntata, premi di fine partita.
- **Foto e musica:** sono due categorie di argomenti. Puoi caricare anche le tue basi audio: restano sul tuo dispositivo.

## Contestazioni e spareggio

- **Domanda contestata:** annulla la domanda in corso, toglie i punti che ha dato e ne fa uscire un'altra. Quella contestata non torna più su quel dispositivo.
- **Spareggio:** se a fine partita c'è parità, si gioca una domanda solo tra le squadre in testa.

## Usare la TV

- **Tabellone:** apri il gioco sulla TV o su un computer collegato, scrivi il codice e scegli il tabellone.
- **Duplicare lo schermo del conduttore:** attiva **Proietto il mio schermo sulla TV**. La risposta esatta resta nascosta fino alla fine della domanda.

## Aggiungere domande

Dal gioco: **Argomenti > Aggiungi domande vostre** (restano su quel dispositivo).

Le domande con immagini e melodie sono in `media.js`. Per aggiungerne altre a tutti: modifica `domande.js`, una domanda per riga:

    Domanda|Giusta|Sbagliata|Sbagliata|Sbagliata

Con `*` davanti è una domanda per bambini.

## Librerie incluse

PeerJS (MIT), qrcode-generator (MIT), carattere Lilita One (SIL OFL), bandiere flag-icons (MIT), sagome Natural Earth (pubblico dominio). Le foto vengono da Wikimedia Commons: autore e licenza sono in `media.js` e compaiono con la risposta. Le melodie sono di pubblico dominio; le registrazioni vengono da Wikimedia Commons, con autore e licenza accanto a ognuna.

## Voci delle battute

La cartella `voci/` contiene le battute registrate (sintesi SVOX Pico): `categoria-numero.mp3`, nell'ordine di `battute.js`. Se si cambia una battuta va rigenerato anche il suo file.
