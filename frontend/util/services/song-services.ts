export const getWaveLikeDuration = (currentTime: number, duration: number, bars = 40) => {
  const result = [];

  for (let i = 0; i < bars; i++) {
    const height = Math.floor(Math.random() * 5) + 1;

    result.push(height);
  } 

  return result;
};
