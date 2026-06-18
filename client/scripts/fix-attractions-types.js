const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '..', 'src', 'constants', 'attractions.ts');
let c = fs.readFileSync(filePath, 'utf8');

// Fix entryFee: 'N' -> entryFee: N (including null)
c = c.replace(/(entryFee):\s+'(\d+(?:\.\d+)?)'/g, '$1: $2');

// Fix rating: 'N.N' -> rating: N.N
c = c.replace(/(rating):\s+'(\d+(?:\.\d+)?)'/g, '$1: $2');

// Fix coordinates: ['N', 'N'] -> coordinates: [N, N]
c = c.replace(/(coordinates):\s+\['([\d.]+)',\s*'([\d.]+)'\]/g, '$1: [$2, $3]');

fs.writeFileSync(filePath, c);
console.log('Fixed numeric types');
const ids = c.match(/id:\s+'([^']+)'/g);
console.log('Total:', ids ? ids.length : 0);
const entryFees = c.match(/entryFee:\s+'/g);
console.log('Remaining quoted entryFee:', entryFees ? entryFees.length : 0);
const ratings = c.match(/rating:\s+'/g);
console.log('Remaining quoted rating:', ratings ? ratings.length : 0);
