import catalog from '../seed/highlights.json' with {type:'json'}
import {writeFileSync} from 'node:fs'
const groups={
 'Feel good':'Home Alone|Tangled|Kung Fu Panda|Ice Age|Free Guy|Night at the Museum|Toy Story 4|The Iron Giant|Robot Dreams|Gifted|Love, Simon',
 'Mind-bending':'Inception|Interstellar|Tenet|The Sixth Sense|Edge of Tomorrow|The Matrix|Shutter Island|The Prestige|Arrival|Fight Club|Donnie Darko',
 'Adrenaline':'The Dark Knight|Skyfall|Furiosa: A Mad Max Saga|Guardians of the Galaxy|Captain America: The Winter Soldier|The Equalizer|Predator|Casino Royale|Aliens|Train to Busan',
 'Date night':'Before Sunrise|Your Name.|Little Women|Chungking Express|Weathering with You|Beauty and the Beast|Love, Simon|Dilwale Dulhania Le Jayenge|Twilight|La La Land',
 'Dark & tense':'Parasite|American Psycho|The Godfather|Mystic River|The Secret in Their Eyes|The Sixth Sense|Train to Busan|The Dark Knight|The Silence of the Lambs|Se7en'
}
for(const [name,titles] of Object.entries(groups)){
 groups[name]=titles.split('|').map(t=>Object.values(catalog).find(d=>d.title===t&&d.poster_path)).filter(Boolean)
 console.log(name,groups[name].length)
}
writeFileSync('public/picks.json',JSON.stringify(groups))

